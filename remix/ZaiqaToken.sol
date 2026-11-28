// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/*
    ███████╗ █████╗ ██╗ ██████╗  █████╗
    ╚══███╔╝██╔══██╗██║██╔═══██╗██╔══██╗
      ███╔╝ ███████║██║██║   ██║███████║
     ███╔╝  ██╔══██║██║██║▄▄ ██║██╔══██║
    ███████╗██║  ██║██║╚██████╔╝██║  ██║
    ╚══════╝╚═╝  ╚═╝╚═╝ ╚══▀▀═╝ ╚═╝  ╚═╝

    ZAIQA TOKEN (ZQA) — the reward currency of Zaiqa.
    Earned only by writing *verified* reviews. Spent on restaurant perks.
*/

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract ZaiqaToken is ERC20, Ownable {
    /// @notice The Zaiqa main contract — the only address allowed to mint rewards
    ///         and move tokens when a user redeems a perk.
    address public engine;

    event EngineSet(address indexed engine);

    constructor() ERC20("Zaiqa", "ZQA") Ownable(msg.sender) {
        // Treasury for testing, airdrops and restaurant perk pools.
        _mint(msg.sender, 100_000 * 10 ** decimals());
    }

    modifier onlyEngine() {
        require(msg.sender == engine, "ZQA: caller is not the Zaiqa engine");
        _;
    }

    /// @notice Connect the Zaiqa main contract (call once after deploying Zaiqa.sol).
    function setEngine(address _engine) external onlyOwner {
        require(_engine != address(0), "ZQA: zero address");
        engine = _engine;
        emit EngineSet(_engine);
    }

    /// @notice Mint review rewards. Only the Zaiqa engine can call this.
    function mintReward(address to, uint256 amount) external onlyEngine {
        _mint(to, amount);
    }

    /// @notice Move ZQA from a customer to a restaurant when a perk is redeemed.
    ///         Only the engine can call it, and only inside redeemPerk(), which is
    ///         always triggered by the customer themselves (so no approve() step needed).
    function engineTransfer(address from, address to, uint256 amount) external onlyEngine {
        _transfer(from, to, amount);
    }
}
