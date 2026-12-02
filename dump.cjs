const XLSX=require('./frontend/node_modules/xlsx');
const wb=XLSX.readFile('C:/Users/John Daile/Downloads/MAP-CONTROL-2026 (2).xlsx',{cellStyles:true});
const name=process.argv[2];
const s=wb.Sheets[name];
const r=XLSX.utils.decode_range(s['!ref']);
const colors={};
for(let R=r.s.r;R<=r.e.r;R++){
  const row=[];
  for(let C=r.s.c;C<=r.e.c;C++){
    const c=s[XLSX.utils.encode_cell({r:R,c:C})];
    if(!c){row.push('.');continue;}
    const fg=c.s&&c.s.fgColor&&(c.s.fgColor.rgb||('t'+c.s.fgColor.theme+(c.s.fgColor.tint?':'+c.s.fgColor.tint.toFixed(2):'')));
    if(fg) colors[fg]=(colors[fg]||0)+1;
    row.push((c.w??c.v??'')+(fg?'{'+fg+'}':''));
  }
  console.log(String(R+1).padStart(3),row.join(' | '));
}
console.log('COLORS',colors);
console.log('MERGES',JSON.stringify((s['!merges']||[]).map(m=>XLSX.utils.encode_range(m))));
