// Computes WCAG contrast ratios for every text/background and control-border pair used in src/ui.css.
const C = {
  paper:"#EEECE2", card:"#F7F6F0", pastel:"#D4D0B9", hairline:"#DAD7C6", kombu:"#394931", kombuHover:"#2E3B27",
  ink:"#262F20", inkSoft:"#4F5A47", artichoke:"#90997F", laurel:"#AFB59D", quick:"#9EA99C", white:"#FFFFFF",
  amberBg:"#F3EBD3", amberInk:"#5E4410", amberLine:"#C4A05A", greenBg:"#E3E7D6", greenInk:"#394931", greenLine:"#AFB59D",
  redBg:"#F2E1DC", redInk:"#7A2620", redLine:"#C98B80", mapBg:"#F0EDE8", control:"#6E7A62",
};
const lum=h=>{const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
const cr=(a,b)=>{const [x,y]=[lum(C[a]),lum(C[b])].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
const T=(k,fg,bg,min,what)=>[what,fg,bg,min];
const rows=[
 ["Body / headings","ink","paper",4.5],["Body on card","ink","card",4.5],
 ["Secondary text","inkSoft","paper",4.5],["Secondary text on card","inkSoft","card",4.5],
 ["Primary button text","white","kombu",4.5],["Primary button hover text","white","kombuHover",4.5],
 ["Quiet button text","inkSoft","paper",4.5],["Disabled button text (filled-current)","inkSoft","pastel",4.5],
 ["Amber result title/text","amberInk","amberBg",4.5],["Green result title/text","greenInk","greenBg",4.5],["Red result text","redInk","redBg",4.5],
 ["Ink on green bg (satellite label)","ink","greenBg",4.5],["Ink on amber bg","ink","amberBg",4.5],
 ["Offline pill text","ink","card",4.5],["Co-op chip text (on map)","ink","card",4.5],
 ["Map hint text","ink","card",4.5],["Kombu icons on card","kombu","card",3],
 ["Amber icon on amber","amberInk","amberBg",3],["Red icon on red","redInk","redBg",3],
 ["Control border: quiet button vs paper (hairline)","hairline","paper",3],
 ["Control border: quiet button vs paper (--control-line)","control","paper",3],
 ["Control border: map button vs map bg (hairline)","hairline","mapBg",3],
 ["Control border: map button vs map bg (--control-line)","control","mapBg",3],
 ["Control border: quick-silver vs map bg","quick","mapBg",3],
 ["Control border: input on card (--control-line)","control","card",3],
 ["Control border: input on card (hairline)","hairline","card",3],
 ["Step segment: kombu (current) vs paper","kombu","paper",3],["Step segment: artichoke (done) vs paper","artichoke","paper",3],["Step segment: laurel (upcoming) vs paper","laurel","paper",3],
 ["Offline dot kombu vs laurel ring","kombu","laurel",3],["Offline dot kombu vs card","kombu","card",3],
 ["Focus outline kombu vs paper","kombu","paper",3],["Focus halo laurel vs paper (decorative)","laurel","paper",1],
 ["Plot stroke kombu vs map bg","kombu","mapBg",3],
];
let fails=0;
console.log("| Pair | Foreground | Background | Ratio | Required | Result |\n|---|---|---|---|---|---|");
for(const [w,f,b,m] of rows){const r=cr(f,b);const ok=r>=m;if(!ok)fails++;console.log(`| ${w} | ${C[f]} | ${C[b]} | ${r.toFixed(2)}:1 | ${m}:1 | ${ok?"pass":"FAIL"} |`)}
console.log("\nfails:",fails);
