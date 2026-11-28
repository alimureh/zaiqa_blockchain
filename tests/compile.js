const solc = require('solc');
const fs = require('fs'), path = require('path');
const dir = require('path').join(__dirname,'..','contracts');
const sources = {};
for (const f of fs.readdirSync(dir)) sources[f] = { content: fs.readFileSync(path.join(dir,f),'utf8') };
const opt = process.argv[2] === 'opt';
const input = { language:'Solidity', sources, settings:{ optimizer:{enabled:opt, runs:200}, outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}} } };
function findImports(p){ const full=require('path').join(__dirname,'node_modules',p); return fs.existsSync(full)?{contents:fs.readFileSync(full,'utf8')}:{error:'nf '+p}; }
const out = JSON.parse(solc.compile(JSON.stringify(input), {import:findImports}));
let bad=false;
for (const e of out.errors||[]) { console.log(e.severity, e.formattedMessage.split('\n').slice(0,4).join('\n')); if(e.severity==='error') bad=true; }
if (bad) process.exit(1);
const res={};
for (const f in out.contracts) for (const c in out.contracts[f]) {
  const k=out.contracts[f][c]; if(!['Zaiqa','ZaiqaToken'].includes(c)) continue;
  res[c]={abi:k.abi, bytecode:'0x'+k.evm.bytecode.object};
  console.log(c, 'deployed size', k.evm.deployedBytecode.object.length/2, 'bytes');
}
fs.writeFileSync(require('path').join(__dirname,'build.json'), JSON.stringify(res));
