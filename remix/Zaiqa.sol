// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/*
    ZAIQA — "Your taste, remembered. Reviews that can't be faked."

    • Restaurants are listed on-chain (pre-loaded as "unclaimed" or self-registered).
    • Customers prove a visit and receive a SOULBOUND Visit Stamp NFT (ERC-721):
        - VERIFIED   → restaurant issued a one-time QR code at the counter
        - SELF CHECK → GPS check-in at an unclaimed restaurant (lower trust tier)
    • Only stamp holders can review. One stamp = one review. Nobody (not even the
      restaurant or the Zaiqa admin) can edit or delete a review.
    • Verified reviews earn ZQA tokens, which can be spent on restaurant perks.
*/

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Base64.sol";
import "@openzeppelin/contracts/utils/Strings.sol";

interface IZaiqaToken {
    function mintReward(address to, uint256 amount) external;
    function engineTransfer(address from, address to, uint256 amount) external;
}

contract Zaiqa is ERC721, Ownable {
    using Strings for uint256;

    // ─────────────────────────────────────────── types
    enum Trust { None, SelfCheckIn, Verified }

    struct Restaurant {
        string name;
        string area;
        string cuisine;
        int32 lat;          // latitude  × 1e6
        int32 lng;          // longitude × 1e6
        address owner;      // address(0) = unclaimed listing
        uint32 visits;
        uint32 reviews;
        uint32 ratingSum;   // sum of all ratings (1-10)
        uint32 verifiedReviews;
        uint32 verifiedRatingSum;
    }

    struct ListingInput {
        string name;
        string area;
        string cuisine;
        int32 lat;
        int32 lng;
    }

    struct Stamp {
        uint32 restaurantId;
        Trust trust;
        uint64 timestamp;
        bool reviewed;
    }

    struct Review {
        address reviewer;
        uint32 restaurantId;
        uint256 stampId;
        uint8 rating;       // 1-10
        Trust trust;
        uint64 timestamp;
        string dishes;      // e.g. "Kabuli Pulao:9|Namkeen Karahi:8"
        string comment;
    }

    struct Perk {
        uint32 restaurantId;
        uint256 cost;       // in ZQA (wei units)
        uint16 minVisits;   // loyalty requirement
        bool active;
        uint32 redeemed;
        string title;
    }

    struct UserStats {
        uint32 stamps;
        uint32 verifiedStamps;
        uint32 reviews;
        uint256 earned;
    }

    // ─────────────────────────────────────────── config
    IZaiqaToken public immutable zqa;
    uint256 public constant REWARD_VERIFIED_VISIT  = 10 ether;  // 10 ZQA
    uint256 public constant REWARD_VERIFIED_REVIEW = 25 ether;  // 25 ZQA
    uint256 public constant REWARD_SELF_REVIEW     = 5 ether;   //  5 ZQA
    uint64  public constant SELF_CHECKIN_COOLDOWN  = 12 hours;

    // ─────────────────────────────────────────── state
    Restaurant[] private _restaurants;
    Stamp[]      private _stamps;        // index = tokenId
    Review[]     private _reviews;
    Perk[]       private _perks;

    mapping(uint256 => mapping(bytes32 => bool)) public validCode;     // restaurantId => codeHash => usable
    mapping(uint256 => uint256[]) private _reviewsOf;                  // restaurantId => reviewIds
    mapping(uint256 => uint256[]) private _perksOf;                    // restaurantId => perkIds
    mapping(address => uint256[]) private _stampsOf;                   // user => stampIds
    mapping(address => uint256[]) private _reviewsBy;                  // user => reviewIds
    mapping(address => UserStats) public stats;
    mapping(address => mapping(uint256 => uint32)) public visitsAt;    // user => restaurantId => visits
    mapping(address => mapping(uint256 => uint64)) public lastSelfCheckIn;
    address[] private _members;

    // ─────────────────────────────────────────── events
    event RestaurantListed(uint256 indexed id, string name, address owner);
    event OwnerAssigned(uint256 indexed id, address owner);
    event CodesIssued(uint256 indexed id, uint256 count);
    event VisitStamped(uint256 indexed stampId, uint256 indexed restaurantId, address indexed visitor, Trust trust);
    event ReviewPosted(uint256 indexed reviewId, uint256 indexed restaurantId, address indexed reviewer, uint8 rating, Trust trust);
    event PerkCreated(uint256 indexed perkId, uint256 indexed restaurantId, uint256 cost, string title);
    event PerkRedeemed(uint256 indexed perkId, uint256 indexed restaurantId, address indexed customer);

    constructor(address token) ERC721("Zaiqa Visit Stamp", "ZSTAMP") Ownable(msg.sender) {
        zqa = IZaiqaToken(token);
    }

    modifier onlyRestaurantOwner(uint256 id) {
        require(id < _restaurants.length, "Zaiqa: no such restaurant");
        require(_restaurants[id].owner == msg.sender, "Zaiqa: not the restaurant owner");
        _;
    }

    // =====================================================================
    //                        ADMIN (Zaiqa platform)
    // =====================================================================

    /// @notice Pre-load real restaurants as UNCLAIMED listings (public info only).
    function addListings(ListingInput[] calldata items) external onlyOwner {
        for (uint256 i = 0; i < items.length; i++) {
            _list(items[i].name, items[i].area, items[i].cuisine, items[i].lat, items[i].lng, address(0));
        }
    }

    /// @notice Hand an unclaimed listing to its verified real-world owner.
    function assignOwner(uint256 id, address newOwner) external onlyOwner {
        require(id < _restaurants.length, "Zaiqa: no such restaurant");
        _restaurants[id].owner = newOwner;
        emit OwnerAssigned(id, newOwner);
    }

    // =====================================================================
    //                        CORE FUNCTIONS (7)
    // =====================================================================

    /// 1) A restaurant (or campus café) registers itself and becomes the owner.
    function registerRestaurant(
        string calldata name, string calldata area, string calldata cuisine, int32 lat, int32 lng
    ) external returns (uint256 id) {
        require(bytes(name).length > 0 && bytes(name).length <= 48, "Zaiqa: bad name");
        id = _list(name, area, cuisine, lat, lng, msg.sender);
    }

    /// 2) Restaurant posts hashes of one-time visit codes (shown as QR at the counter).
    ///    hash = keccak256(abi.encodePacked(restaurantId, code))
    function issueVisitCodes(uint256 id, bytes32[] calldata codeHashes) external onlyRestaurantOwner(id) {
        for (uint256 i = 0; i < codeHashes.length; i++) {
            validCode[id][codeHashes[i]] = true;
        }
        emit CodesIssued(id, codeHashes.length);
    }

    /// 3) Customer scans the QR → VERIFIED soulbound stamp + 10 ZQA.
    function claimVisit(uint256 id, string calldata code) external returns (uint256 stampId) {
        require(id < _restaurants.length, "Zaiqa: no such restaurant");
        bytes32 h = keccak256(abi.encodePacked(id, code));
        require(validCode[id][h], "Zaiqa: invalid or already-used code");
        require(_restaurants[id].owner != msg.sender, "Zaiqa: owners can't stamp themselves");
        validCode[id][h] = false; // one-time use
        stampId = _stamp(id, Trust.Verified);
        stats[msg.sender].verifiedStamps++;
        _reward(msg.sender, REWARD_VERIFIED_VISIT);
    }

    /// 4) GPS self check-in, only for UNCLAIMED listings (lower trust tier).
    ///    Location is checked in the browser — it can't be proven on-chain (oracle problem),
    ///    which is exactly why these stamps are marked as a lower trust level.
    function selfCheckIn(uint256 id) external returns (uint256 stampId) {
        require(id < _restaurants.length, "Zaiqa: no such restaurant");
        require(_restaurants[id].owner == address(0), "Zaiqa: claimed restaurant - scan their QR instead");
        require(block.timestamp >= lastSelfCheckIn[msg.sender][id] + SELF_CHECKIN_COOLDOWN, "Zaiqa: check-in cooldown (12h)");
        lastSelfCheckIn[msg.sender][id] = uint64(block.timestamp);
        stampId = _stamp(id, Trust.SelfCheckIn);
    }

    /// 5) Review a visit. Requires owning an unused stamp. One stamp = one review.
    function submitReview(uint256 stampId, uint8 rating, string calldata dishes, string calldata comment)
        external returns (uint256 reviewId)
    {
        require(stampId < _stamps.length && ownerOf(stampId) == msg.sender, "Zaiqa: no visit stamp - visit first!");
        Stamp storage s = _stamps[stampId];
        require(!s.reviewed, "Zaiqa: this visit is already reviewed");
        require(rating >= 1 && rating <= 10, "Zaiqa: rating must be 1-10");
        require(bytes(comment).length <= 280 && bytes(dishes).length <= 280, "Zaiqa: text too long");

        s.reviewed = true;
        reviewId = _reviews.length;
        _reviews.push(Review(msg.sender, s.restaurantId, stampId, rating, s.trust, uint64(block.timestamp), dishes, comment));
        _reviewsOf[s.restaurantId].push(reviewId);
        _reviewsBy[msg.sender].push(reviewId);

        Restaurant storage r = _restaurants[s.restaurantId];
        r.reviews++;
        r.ratingSum += rating;
        if (s.trust == Trust.Verified) {
            r.verifiedReviews++;
            r.verifiedRatingSum += rating;
        }
        stats[msg.sender].reviews++;
        _reward(msg.sender, s.trust == Trust.Verified ? REWARD_VERIFIED_REVIEW : REWARD_SELF_REVIEW);
        emit ReviewPosted(reviewId, s.restaurantId, msg.sender, rating, s.trust);
    }

    /// 6) Restaurant creates a loyalty perk, e.g. "Free chai" for 50 ZQA, min 2 visits.
    function createPerk(uint256 id, string calldata title, uint256 cost, uint16 minVisits)
        external onlyRestaurantOwner(id) returns (uint256 perkId)
    {
        require(bytes(title).length > 0 && bytes(title).length <= 64, "Zaiqa: bad title");
        perkId = _perks.length;
        _perks.push(Perk(uint32(id), cost, minVisits, true, 0, title));
        _perksOf[id].push(perkId);
        emit PerkCreated(perkId, id, cost, title);
    }

    /// 7) Customer redeems a perk: ZQA moves from customer → restaurant owner.
    function redeemPerk(uint256 perkId) external {
        require(perkId < _perks.length, "Zaiqa: no such perk");
        Perk storage p = _perks[perkId];
        require(p.active, "Zaiqa: perk inactive");
        require(visitsAt[msg.sender][p.restaurantId] >= p.minVisits, "Zaiqa: not enough visits for this perk");
        address restOwner = _restaurants[p.restaurantId].owner;
        require(restOwner != address(0), "Zaiqa: restaurant unclaimed");
        zqa.engineTransfer(msg.sender, restOwner, p.cost);
        p.redeemed++;
        emit PerkRedeemed(perkId, p.restaurantId, msg.sender);
    }

    /// Restaurant can switch a perk off.
    function setPerkActive(uint256 perkId, bool active) external onlyRestaurantOwner(_perks[perkId].restaurantId) {
        _perks[perkId].active = active;
    }

    // =====================================================================
    //                               VIEWS
    // =====================================================================

    function restaurantCount() external view returns (uint256) { return _restaurants.length; }
    function stampCount() external view returns (uint256) { return _stamps.length; }
    function reviewCount() external view returns (uint256) { return _reviews.length; }
    function memberCount() external view returns (uint256) { return _members.length; }

    function getRestaurant(uint256 id) external view returns (Restaurant memory) { return _restaurants[id]; }
    function getAllRestaurants() external view returns (Restaurant[] memory) { return _restaurants; }
    function getStamp(uint256 id) external view returns (Stamp memory) { return _stamps[id]; }

    function getReviewsOf(uint256 restaurantId) external view returns (Review[] memory out) {
        uint256[] storage ids = _reviewsOf[restaurantId];
        out = new Review[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) out[i] = _reviews[ids[i]];
    }

    function getReviewsBy(address user) external view returns (Review[] memory out) {
        uint256[] storage ids = _reviewsBy[user];
        out = new Review[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) out[i] = _reviews[ids[i]];
    }

    function getStampsOf(address user) external view returns (uint256[] memory ids, Stamp[] memory out) {
        ids = _stampsOf[user];
        out = new Stamp[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) out[i] = _stamps[ids[i]];
    }

    function getPerksOf(uint256 restaurantId) external view returns (uint256[] memory ids, Perk[] memory out) {
        ids = _perksOf[restaurantId];
        out = new Perk[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) out[i] = _perks[ids[i]];
    }

    function getLeaderboard() external view returns (address[] memory users, UserStats[] memory s) {
        users = _members;
        s = new UserStats[](users.length);
        for (uint256 i = 0; i < users.length; i++) s[i] = stats[users[i]];
    }

    /// Fully on-chain SVG stamp art (visible in wallets / NFT viewers).
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        Stamp memory s = _stamps[tokenId];
        Restaurant memory r = _restaurants[s.restaurantId];
        bool v = s.trust == Trust.Verified;
        string memory json = string.concat(
            '{"name":"Zaiqa Stamp #', tokenId.toString(), ' - ', r.name,
            '","description":"Soulbound proof of a real visit, recorded on-chain by Zaiqa.","attributes":[',
            _attrs(r, v, s.timestamp),
            '],"image":"data:image/svg+xml;base64,', Base64.encode(bytes(_svg(r, v, tokenId))), '"}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    function _attrs(Restaurant memory r, bool v, uint64 ts) internal pure returns (string memory) {
        return string.concat(
            '{"trait_type":"Restaurant","value":"', r.name, '"},',
            '{"trait_type":"Area","value":"', r.area, '"},',
            '{"trait_type":"Trust","value":"', v ? "Verified" : "Self check-in", '"},',
            '{"display_type":"date","trait_type":"Visited","value":', uint256(ts).toString(), '}'
        );
    }

    function _svg(Restaurant memory r, bool v, uint256 tokenId) internal pure returns (string memory) {
        string memory ink = v ? "#E8A33D" : "#9AA3AE";
        string memory head = string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#17120E"/>',
            '<circle cx="200" cy="200" r="150" fill="none" stroke="', ink, '" stroke-width="10"/>',
            '<circle cx="200" cy="200" r="128" fill="none" stroke="', ink, '" stroke-width="3" stroke-dasharray="6 8"/>'
        );
        return string.concat(
            head,
            '<text x="200" y="150" font-family="Georgia,serif" font-size="22" fill="', ink, '" text-anchor="middle" letter-spacing="6">ZAIQA</text>',
            '<text x="200" y="205" font-family="Georgia,serif" font-size="26" font-weight="bold" fill="#F5EBDD" text-anchor="middle">', r.name, '</text>',
            '<text x="200" y="240" font-family="monospace" font-size="15" fill="', ink, '" text-anchor="middle">', r.area, '</text>',
            '<text x="200" y="285" font-family="monospace" font-size="14" fill="#F5EBDD" text-anchor="middle">',
            v ? "VERIFIED VISIT #" : "SELF CHECK-IN #", tokenId.toString(), '</text></svg>'
        );
    }

    // =====================================================================
    //                              INTERNAL
    // =====================================================================

    function _list(string memory name, string memory area, string memory cuisine, int32 lat, int32 lng, address owner_)
        internal returns (uint256 id)
    {
        id = _restaurants.length;
        _restaurants.push(Restaurant(name, area, cuisine, lat, lng, owner_, 0, 0, 0, 0, 0));
        emit RestaurantListed(id, name, owner_);
    }

    function _stamp(uint256 restaurantId, Trust trust) internal returns (uint256 stampId) {
        stampId = _stamps.length;
        _stamps.push(Stamp(uint32(restaurantId), trust, uint64(block.timestamp), false));
        _stampsOf[msg.sender].push(stampId);
        if (stats[msg.sender].stamps == 0) _members.push(msg.sender);
        stats[msg.sender].stamps++;
        visitsAt[msg.sender][restaurantId]++;
        _restaurants[restaurantId].visits++;
        _safeMint(msg.sender, stampId);
        emit VisitStamped(stampId, restaurantId, msg.sender, trust);
    }

    function _reward(address to, uint256 amount) internal {
        stats[to].earned += amount;
        zqa.mintReward(to, amount);
    }

    /// SOULBOUND: stamps can be minted but never transferred.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        address from = _ownerOf(tokenId);
        require(from == address(0), "Zaiqa: stamps are soulbound (non-transferable)");
        return super._update(to, tokenId, auth);
    }
}
