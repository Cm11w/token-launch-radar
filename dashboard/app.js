// Launch Radar (radar-10 revisor). Implied recomputed vs board.json; verdicts re-run live
// (FARM/SKIP/WAIT/MARGINAL per README rule). ⌘K focuses search; WAIT rows show re-entry TVL.
(function(){'use strict';
const $=(id)=>document.getElementById(id);
const $$=(q)=>document.querySelectorAll(q);
const N="<td class=\"num\">",H="<th class=\"num\">",RR="<span class=\"rankrange\">",SM="<span class=\"small\">";
const D=window.RADAR;
const V=D.valuation;
const O=D.odds_model;
const ROWS=D.rows;
const app=$('app');
const esc=(s)=>String(s==null?'':s).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=(v)=>{// compact dollars: $68.7M, $950k, $12.30, -$28
const neg=v<0;const a=Math.abs(v);
let s;
if(a>=1e9)s='$'+(a/1e9).toFixed(2)+'B';
else if(a>=1e6)s='$'+(a/1e6).toFixed(1)+'M';
else if(a>=1e3)s='$'+(a/1e3).toFixed(1)+'k';
else s='$'+a.toFixed(2);
return(neg?'-':'')+s;
};
const moneyFull=(v)=>(v<0?'-$':'$')+Math.abs(Math.round(v)).toLocaleString('en-US');
const pct=(v,d)=>(v==null?'—':(v>=0?'+':'')+v.toFixed(d==null?1:d)+'%');
const oddsPct=(o)=>Math.round(o*100)+'%';
const ageFmt=(days)=>{if(days==null)return '—';
if(days<365)return days+' d';
return(days/365).toFixed(1)+' yr';
};
const tierChip=(t)=>'<span class="chip '+(t==='watchlist'?'wl':t==='off-list'?'off':'early')+'">'+(t==='watchlist'?'Watchlist':t==='off-list'?'Off-list':'Early')+'</span>';
const kv=(pairs,cls)=>'<div class="kv'+(cls?' '+cls:'')+'">'+pairs.map((p)=>'<div><span>'+p[0]+'</span><b>'+p[1]+'</b></div>').join('')+'</div>';
const verdictChip=(v)=>'<span class="chip '+v+'">'+v+'</span>';
const chainsShort=(r)=>{if(!r.chains||r.chains.length===0)return r.farm_chain||'—';
return r.farm_chain+(r.chains.length>1?' +'+(r.chains.length-1):'');
};
const S={
verdict:'ALL',tier:'ALL',dep:'5000',share:7,horizon:12,q:'',cat:'',chain:'',compare:[],budget:25000,cell:null,sort:'rank',};
const planDeposit=(tvl)=>Math.min(10000,Math.max(1000,Math.round((tvl*0.0002)/100)*100));
const depositOf=(r)=>(S.dep==='plan'?planDeposit(r.tvl_usd):Number(S.dep));
function econ(r,depOverride,shareOverride){const dep=depOverride==null?depositOf(r):depOverride;
const share=(shareOverride==null?S.share:shareOverride)/100;
const W=S.horizon;
const fees=Math.round(((11+W)*r.gas_per_tx+1)*100)/100;
const drop=(r.implied_value_usd*share*dep)/(r.tvl_usd+dep);
const dropIf=(r.if_launches_usd*share*dep)/(r.tvl_usd+dep);
const net=drop-fees;
const tbill=(dep*0.04*W)/52;
const hours=(85+10*W)/60;
const nph=net/hours;
const change=r.change_7d==null?0:r.change_7d;
let verdict='MARGINAL';
if(net>tbill&&nph>=25&&r.odds>=0.5&&r.peers_n>=2&&change>-15)verdict='FARM';
else if(net<=0||change<=-25)verdict='SKIP';
else if(change<=-17)verdict='WAIT';
return{dep,fees,drop,dropIf,net,tbill,hours,nph,verdict,change};}
const reentry=(r)=>r.change_7d==null?null:(0.83/(1+r.change_7d/100)-1)*100;
function recompute(){let ok=0;
for(const r of ROWS){
const v=Math.min(100000000000,Math.max(1,Math.round(r.size_curve_usd*r.category_factor*r.term_factor*r.odds)));
if(v===r.implied_value_usd)ok++;}
return ok;}
function sealHere(){const text=JSON.stringify(ROWS.map((r)=>[r.slug,r.implied_value_usd,r.odds]));
let h=2166136261;
for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}
return(h>>>0).toString(16).padStart(8,'0');}
const RECOMPUTED=recompute();
const SEAL=sealHere();
function mkLog(W,H,L,B,T,R,x0,x1,y0,y1){const X=(v)=>L+((v-x0)/(x1-x0))*(W-L-R);const Y=(v)=>H-B-((v-y0)/(y1-y0))*(H-B-T);let s='';for(let g=Math.ceil(x0);g<=x1;g++)s+='<line class="gridline" x1="'+X(g).toFixed(1)+'" y1="'+T+'" x2="'+X(g).toFixed(1)+'" y2="'+(H-B)+'" stroke-dasharray="2 3"/><text x="'+X(g).toFixed(1)+'" y="'+(H-B+13)+'" text-anchor="middle">'+money(Math.pow(10,g))+'</text>';for(let g=Math.ceil(y0);g<=y1;g++)s+='<line class="gridline" x1="'+L+'" y1="'+Y(g).toFixed(1)+'" x2="'+(W-R)+'" y2="'+Y(g).toFixed(1)+'" stroke-dasharray="2 3"/><text x="'+(L-4)+'" y="'+(Y(g)+3).toFixed(1)+'" text-anchor="end">'+money(Math.pow(10,g))+'</text>';return{X,Y,s};}
function blindSVG(){const pts=D.priced_peers.filter((p)=>p.loo_usd);const vals=pts.flatMap((p)=>[Math.log10(p.loo_usd),Math.log10(p.mcap_usd)]);const a=Math.floor(Math.min(...vals)),b=Math.ceil(Math.max(...vals));const m=mkLog(320,118,34,20,5,16,a,b,a,b);const d3=Math.log10(3);let s='<svg viewBox="0 0 320 118">'+m.s;s+='<line x1="'+m.X(a)+'" y1="'+m.Y(a)+'" x2="'+m.X(b)+'" y2="'+m.Y(b)+'" stroke="#7cc4ff" stroke-width="1.5"/><line x1="'+m.X(a)+'" y1="'+m.Y(a+d3)+'" x2="'+m.X(b-d3)+'" y2="'+m.Y(b)+'" stroke="#71879e" stroke-dasharray="3 3"/><line x1="'+m.X(a+d3)+'" y1="'+m.Y(a)+'" x2="'+m.X(b)+'" y2="'+m.Y(b-d3)+'" stroke="#71879e" stroke-dasharray="3 3"/>';for(const p of pts)s+='<circle cx="'+m.X(Math.log10(p.loo_usd)).toFixed(1)+'" cy="'+m.Y(Math.log10(p.mcap_usd)).toFixed(1)+'" r="2.1" fill="#e8a33d" fill-opacity="0.8"><title>'+esc(p.name)+'</title></circle>';return s+'</svg>';}
const DRV={age:'age',family:'family',size:'size',growth:'growth',chains:'chains'};
function drivers(r){return r.odds_terms.map((t)=>(t.k>=0?'+':'−')+DRV[t.t]).join(' ');}
function curveVal(x,off){return Math.exp(V.intercept_global+V.slope_log_tvl*Math.log(x)+((V.coefs&&V.coefs.curve)||0)*Math.pow(Math.log(x/1e8),2)/10+off);}
function sizeCurveSVG(r){const pts=D.priced_peers;const W=560,H=292,L=46,B=26,T=8,R=24;const xs=pts.map((p)=>Math.log10(p.tvl_usd)).concat([Math.log10(r.tvl_usd)]);const ys=pts.map((p)=>Math.log10(p.mcap_usd)).concat([Math.log10(r.if_launches_usd),Math.log10(r.implied_value_usd)]);const x0=Math.floor(Math.min(...xs)),x1=Math.ceil(Math.max(...xs)),y0=Math.floor(Math.min(...ys)),y1=Math.ceil(Math.max(...ys));const m=mkLog(W,H,L,B,T,R,x0,x1,y0,y1);let s='<svg width="100%" viewBox="0 0 '+W+' '+H+'">'+m.s;const q=V.quantiles;let top='',bot='',line='';for(let i=0;i<=40;i++){const lx=x0+(x1-x0)*i/40;const v=Math.log10(curveVal(Math.pow(10,lx),r.category_offset));top+=m.X(lx).toFixed(1)+','+m.Y(v+q.q75/Math.LN10).toFixed(1)+' ';bot=m.X(lx).toFixed(1)+','+m.Y(v+q.q25/Math.LN10).toFixed(1)+' '+bot;line+=(i?'L':'M')+m.X(lx).toFixed(1)+' '+m.Y(v).toFixed(1);}s+='<polygon points="'+top+bot+'" fill="#4f9be0" fill-opacity="0.13"/><path d="'+line+'" fill="none" stroke="#7cc4ff" stroke-width="2"/>';for(const p of pts)s+='<circle cx="'+m.X(Math.log10(p.tvl_usd)).toFixed(1)+'" cy="'+m.Y(Math.log10(p.mcap_usd)).toFixed(1)+'" r="2.4" fill="'+(p.dated?'#4f9be0':'#e8a33d')+'" fill-opacity="0.7"><title>'+esc(p.name)+'</title></circle>';r.peers.forEach((p)=>{s+='<circle cx="'+m.X(Math.log10(p.tvl_usd)).toFixed(1)+'" cy="'+m.Y(Math.log10(p.mcap_usd)).toFixed(1)+'" r="5" fill="none" stroke="#eaf4ff" stroke-width="1.3"/>';});const px=m.X(Math.log10(r.tvl_usd)),py=m.Y(Math.log10(r.if_launches_usd)),iy=m.Y(Math.log10(r.implied_value_usd));s+='<line x1="'+px.toFixed(1)+'" y1="'+py.toFixed(1)+'" x2="'+px.toFixed(1)+'" y2="'+iy.toFixed(1)+'" stroke="#3fae7a" stroke-dasharray="4 3"/><circle cx="'+px.toFixed(1)+'" cy="'+py.toFixed(1)+'" r="5" fill="none" stroke="#3fae7a" stroke-width="2"/><circle cx="'+px.toFixed(1)+'" cy="'+iy.toFixed(1)+'" r="4" fill="#3fae7a"/>';const anch=px>W-200?'end':'start';const dx=anch==='end'?-8:8;s+='<text class="lbl" x="'+(px+dx).toFixed(1)+'" y="'+(py-6).toFixed(1)+'" text-anchor="'+anch+'">if launches '+money(r.if_launches_usd)+'</text><text class="lbl" x="'+(px+dx).toFixed(1)+'" y="'+(iy+12).toFixed(1)+'" text-anchor="'+anch+'">implied '+money(r.implied_value_usd)+' (×'+oddsPct(r.odds)+')</text>';return s+'</svg>';}
function waterfallSVG(r,e){const time=25*e.hours;const surplus=e.drop-e.fees-e.tbill-time;const items=[['Drop',e.drop,'#3fae7a'],['Fees',-e.fees,'#b0524a'],['T-bill',-e.tbill,'#b0524a'],['Time',-time,'#b0524a'],['Excess',surplus,surplus>=0?'#3fae7a':'#b0524a']];const W=560,H=196,L=8,B=24,T=16;const vals=[0];let run=0;for(let i=0;i<4;i++){run+=items[i][1];vals.push(run);}const hi=Math.max(...vals.concat([surplus])),lo=Math.min(...vals.concat([surplus]));const pad=(hi-lo)*0.14||1;const Y=(v)=>T+(hi+pad-v)/((hi+pad)-(lo-pad))*(H-B-T);const bw=(W-L-8)/5;let s='<svg width="100%" viewBox="0 0 '+W+' '+H+'"><line x1="'+L+'" y1="'+Y(0).toFixed(1)+'" x2="'+(W-8)+'" y2="'+Y(0).toFixed(1)+'" stroke="#71879e"/>';let cum=0;items.forEach((it,i)=>{const x=L+i*bw+6;let y1,y2;if(i===0){y1=Y(it[1]);y2=Y(0);cum=it[1];}else if(i<4){y1=Y(cum+it[1]);y2=Y(cum);s+='<line x1="'+(x-6).toFixed(1)+'" y1="'+y2.toFixed(1)+'" x2="'+x.toFixed(1)+'" y2="'+y2.toFixed(1)+'" stroke="#71879e" stroke-dasharray="2 2"/>';cum+=it[1];}else{y1=Y(it[1]);y2=Y(0);}s+='<rect x="'+x.toFixed(1)+'" y="'+Math.min(y1,y2).toFixed(1)+'" width="'+(bw-12).toFixed(1)+'" height="'+Math.max(1,Math.abs(y2-y1)).toFixed(1)+'" fill="'+it[2]+'" fill-opacity="0.85"/><text x="'+(x+(bw-12)/2).toFixed(1)+'" y="'+(Math.min(y1,y2)-3).toFixed(1)+'" text-anchor="middle">'+money(it[1])+'</text><text x="'+(x+(bw-12)/2).toFixed(1)+'" y="'+(H-8)+'" text-anchor="middle">'+it[0]+'</text>';});return s+'</svg>';}
function valTable(r){const L={intercept:'Intercept',size:'Size curve, ln TVL',curve:'Curvature, (ln TVL/$100M)²/10',category:'Category offset'};const rows=r.val_terms.map((t)=>{const inp=t.t==='intercept'?'1':t.t==='category'?'n='+t.x+' · ×'+r.category_factor.toFixed(2):t.x.toFixed(3);return '<tr><td>'+L[t.t]+'</td>'+N+''+t.c.toFixed(3)+'</td>'+N+''+inp+'</td>'+N+''+t.k.toFixed(3)+'</td></tr>';}).join('');const tot=r.val_terms.reduce((s,t)=>s+t.k,0);return '<table><thead><tr><th>Term</th>'+H+'Coefficient</th>'+H+'Input</th>'+H+'ln contribution</th></tr></thead><tbody>'+rows+'<tr><td><b>ln(value)</b></td><td></td><td></td>'+N+'<b>'+tot.toFixed(3)+'</b></td></tr><tr><td><b>Value if it launches</b></td><td></td><td></td>'+N+'<b>'+moneyFull(r.if_launches_usd)+'</b></td></tr></tbody></table>';}
function oddsDetailTable(r){const L={age:'Age, years listed',family:'Family rate',size:'Size, ln TVL',growth:'7-day growth',chains:'Chain breadth'};const rawF={age:(x)=>x.toFixed(2)+' yr',family:(x)=>(x>=0?'+':'')+x.toFixed(3),size:(x)=>x.toFixed(2),growth:(x)=>pct(x*100),chains:(x)=>x.toFixed(2)};const rows='<tr><td>Intercept</td>'+N+''+O.b0.toFixed(3)+'</td>'+N+'1</td>'+N+''+O.b0.toFixed(3)+'</td></tr>'+r.odds_terms.map((t)=>'<tr><td>'+L[t.t]+' '+SM+'('+rawF[t.t](t.x)+')</span></td>'+N+''+t.c.toFixed(3)+'</td>'+N+''+t.z.toFixed(2)+'</td>'+N+''+t.k.toFixed(3)+'</td></tr>').join('');const logit=O.b0+r.odds_terms.reduce((s,t)=>s+t.k,0);const rawO=(r.g_max-r.g_now)/(1-r.g_now);const clampNote=(rawO<0.02||rawO>0.97)?' (clamped 2–97%)':'';return '<table><thead><tr><th>Term</th>'+H+'Coefficient</th>'+H+'Input (z)</th>'+H+'Logit contribution</th></tr></thead><tbody>'+rows+'<tr><td><b>logit G</b></td><td></td><td></td>'+N+'<b>'+logit.toFixed(3)+'</b></td></tr></tbody></table><p class="note" style="margin:4px 0 0">G = σ(logit) = <b>'+oddsPct(r.g_now)+'</b> tokenised by now · G(4yr) <b>'+oddsPct(r.g_max)+'</b> · odds = (G(4yr) − G) / (1 − G) = <b>'+oddsPct(r.odds)+'</b>'+clampNote+'. F(age) '+Math.round(r.f_age*100)+'%, Fmax '+Math.round(r.f_max*100)+'%.</p>';}
function detailKpis(r){const card=(t,v,d)=>'<div class="kpi"><div class="t">'+t+'</div><div class="v">'+v+'</div><div class="d">'+d+'</div></div>';return '<div class="kpis kpis5">'+card('Implied value',money(r.implied_value_usd),'P25–P75 '+money(r.p25_usd)+'–'+money(r.p75_usd))+card('If it launches',money(r.if_launches_usd),'size curve ×'+(r.size_curve_usd/r.tvl_usd).toFixed(2)+' · rank range '+r.rank_lo+'–'+r.rank_hi)+card('Token odds',oddsPct(r.odds),'12 wk '+oddsPct(r.odds_12wk)+' · 1 yr '+oddsPct(r.odds_1y))+card('TVL · 7d',money(r.tvl_usd),(r.change_7d==null?'—':pct(r.change_7d))+' in 7 days · '+ageFmt(r.age_days)+' tokenless')+card('Farm verdict at $5K',verdictChip(r.verdict)+' '+money(r.net_per_hour)+'/h','net '+money(r.net_usd)+' · fees '+money(r.fees_usd))+'</div>';}

function header(view){
const link=(href,label,key)=>'<a href="'+href+'"'+(view===key?' class="on"':'')+'>'+label+'</a>';
return '<header class="top"><div><h1>Launch Radar</h1><div class="sub">pre-token protocols, valued from their own record</div></div>'+'<div><div class="meta">DefiLlama snapshot '+esc(D.as_of)+' · model '+esc(D.model_version)+' · refit in browser</div>'+'<nav class="views" style="justify-content:flex-end;margin:5px 0 0">'+link('#board','Board','board')+link('#peers','Priced peers','peers')+link('#farmbook','Farm book','farmbook')+link('#method','Method &amp; evidence','method')+'</nav></div></header>';}
const GROUP_COLORS=['#4f9be0','#e8a33d','#3fae7a','#7d8aa0','#5a6a80','#b0524a','#8a6bb0','#4a7d8a','#a08a4a'];
function accountingPanel(){const total=D.counts.scanned;
const segs=D.accounting.map((g,i)=>'<div style="width:'+((g.count/total)*100).toFixed(2)+'%;background:'+GROUP_COLORS[i%GROUP_COLORS.length]+'" title="'+esc(g.label)+': '+g.count+'"></div>').join('');
const legend=D.accounting.map((g,i)=>'<span><i style="background:'+GROUP_COLORS[i%GROUP_COLORS.length]+'"></i>'+esc(g.label)+' <b>'+g.count+'</b></span>').join('');
const passes=D.integrity.filter((c)=>c.label==='recomputed from coefficients'?RECOMPUTED===ROWS.length:c.label==='seal'?SEAL===D.seal:c.pass).length;
const ok=passes===D.integrity.length;
const check='<p class="selfcheck'+(ok?'':' bad')+'">'+(ok?'✓':'✗')+' '+passes+'/'+D.integrity.length+' self-checks pass · '+RECOMPUTED+'/'+ROWS.length+' recomputed here · checksum '+SEAL+(SEAL===D.seal?' = board.json':' ≠ board.json')+' · 0 board names in code</p>';
const never=D.never_ranked.map((x)=>esc(x.name)+' '+money(x.tvl_usd)+' ('+esc(x.group.replace('out-',''))+')').join(' · ');
return '<section class="panel"><h2>Protocol accounting<span class="r">'+total+' protocols, one group each: '+D.counts.board+' ranked, '+D.counts.priced+' record a token, '+D.counts.aside+' set aside</span></h2>'+'<div class="acctbar">'+segs+'</div><div class="legend">'+legend+'</div>'+check+'<p class="note" style="margin:4px 0 0">Never ranked, however large: '+never+' — set aside by rule, not size.</p></section>';}
const statusOf=(a)=>(a.kept?'<span class="kept">kept</span>':a.note==='must not help'?'<span class="ctrl">must not help</span>':'<span class="notkept">tested</span>');
function ablationTable(){
const gain=(x,base)=>' '+SM+'('+(x<=base?'−':'+')+Math.abs((1-x/base)*100).toFixed(0)+'%)</span>';
const rows=V.ablation.map((a)=>{const status=a.term==='flat'?'<span class="notkept">baseline</span>':statusOf(a);
return '<tr><td>'+esc(a.label.replace('+ control: growth of another peer','+ control (placebo)'))+'</td>'+N+'×'+a.loo_miss.toFixed(2)+(a.term==='flat'?'':gain(a.loo_miss,V.flat.loo_miss))+'</td>'+N+'×'+a.wf_miss.toFixed(2)+(a.term==='flat'?'':gain(a.wf_miss,V.flat.wf_miss))+'</td><td>'+status+'</td></tr>';
}).join('');
return '<table><thead><tr><th>Term, added in order</th>'+H+'Leave-one-out</th>'+H+'Walk-forward</th><th></th></tr></thead><tbody>'+rows+'</tbody></table>';}
function oddsTable(){const rows=O.ablation.map((a)=>{
const status=a.term==='global'?'<span class="notkept">baseline</span>':statusOf(a);
return '<tr><td>'+esc(a.label.replace('+ control: growth of another peer','+ control (placebo)'))+'</td>'+N+''+a.tenfold_brier.toFixed(3)+' ('+Math.round(a.tenfold_called_right_pct)+'%)</td>'+N+''+a.wf_brier.toFixed(3)+' ('+Math.round(a.wf_called_right_pct)+'%)</td><td>'+status+'</td></tr>';
}).join('');
return '<table><thead><tr><th>Term, added in order</th>'+H+'Ten-fold</th>'+H+'Walk-forward</th><th></th></tr></thead><tbody>'+rows+'</tbody></table>';}
function rangeTable(){const c=V.coverage;
const row=(label,loo,wf)=>'<tr><td>'+label+'</td>'+N+''+loo.toFixed(0)+'%</td>'+N+''+wf.toFixed(0)+'%</td></tr>';
const cats=V.categories.map((x)=>x.factor);
const betaTxt=Object.keys(O.beta).map((t)=>t+' '+(O.beta[t]>=0?'+':'')+O.beta[t].toFixed(2)).join(', ');
const notKept=V.ablation.filter((a)=>!a.kept&&a.term!=='flat').map((a)=>a.term).join(', ');
return '<table><thead><tr><th>Share of real caps</th>'+H+'Leave-one-out</th>'+H+'Walk-forward</th></tr></thead><tbody>'+row('within ×3 of the model',c.loo.within3_pct,c.wf.within3_pct)+row('inside P25–P75, stated 50%',c.loo.inside2575_pct,c.wf.inside2575_pct)+row('inside P10–P90, stated 80%',c.loo.inside1090_pct,c.wf.inside1090_pct)+'</tbody></table>'+'<p class="note">Fit ±s.e. ('+V.bootstrap.n+' refits): '+V.intercept_global.toFixed(2)+'±'+V.bootstrap.se_intercept.toFixed(2)+' + '+V.slope_log_tvl.toFixed(2)+'±'+V.bootstrap.se_slope.toFixed(2)+'·logTVL; slope sign '+V.bootstrap.sign_holds.slope_pct.toFixed(1)+'%'+(V.bootstrap.sign_holds.curve_pct!=null?', curve '+V.bootstrap.sign_holds.curve_pct.toFixed(1)+'%':'')+'. WF halves ×'+V.wf_halves.h1.miss_x.toFixed(2)+'/×'+V.wf_halves.h2.miss_x.toFixed(2)+'. Category ×'+Math.min(...cats).toFixed(2)+'–×'+Math.max(...cats).toFixed(2)+' (ridge '+V.shrink_k+'). Odds: '+esc(betaTxt)+'. '+esc(notKept)+' fail held-out; age/size/growth via odds.</p>';}
function evidencePanel(){
return '<section class="panel"><h2>Out-of-sample evidence<span class="r">kept only if it lowers both misses</span></h2>'+'<div class="cols3"><div><div class="small" style="margin-bottom:4px">Value if it launches · miss, '+D.counts.train_n+' dated peers</div>'+ablationTable()+'</div>'+'<div><div class="small" style="margin-bottom:4px">Token odds · Brier (called right), '+O.dated_n+' dated peers</div>'+oddsTable()+'</div>'+'<div><div class="small" style="margin-bottom:4px">Is the printed range honest?</div>'+rangeTable()+'</div></div></section>';}
function kpis(){const vKept=V.ablation.filter((a)=>a.kept&&a.term!=='flat').length;
const vTotal=V.ablation.length-1;
const oKept=O.ablation.filter((a)=>a.kept&&a.term!=='global').length;
const oTotal=O.ablation.length-1;
const vc=verdictCounts();
const card=(t,v,d,fn)=>'<div class="kpi"><div class="t">'+t+'</div><div class="v">'+v+'</div><div class="d">'+d+'</div><div class="fn">'+fn+'</div></div>';
return '<div class="kpis">'+card('OOS miss (WF)','×'+V.wf.miss_x.toFixed(2)+' <small>vs ×'+V.flat.wf_miss.toFixed(2)+' flat</small>','LOO ×'+V.loo.miss_x.toFixed(2)+' vs flat ×'+V.flat.loo_miss.toFixed(2),'fitValuation() · wfPreds()')+card('Range honest?',Math.round(V.coverage.wf.inside2575_pct)+'% · '+Math.round(V.coverage.wf.inside1090_pct)+'%','later caps in P25–P75/P10–P90 (stated 50/80%)','valuationReport() · coverageOf()')+card('Token odds Brier',O.tenfold.brier.toFixed(3)+' <small>vs '+O.tenfold.base_brier.toFixed(3)+'</small>','WF '+O.wf.brier.toFixed(3)+' vs '+O.wf.base_brier.toFixed(3)+'; '+Math.round(O.wf.called_right_pct)+'% right','oddsReport() · oddsOf()')+card('Terms survived',vKept+' of '+vTotal+' · '+oKept+' of '+oTotal,'value · odds; rest shown, not used','valuationReport() · oddsReport()')+card('Worth farming',vc.FARM+' of '+ROWS.length,'beats T-bill & $25/h; '+vc.WAIT+' wait, '+vc.MARGINAL+' marginal, '+vc.SKIP+' skip','farmVerdict() · econ()')+card('Watchlist ranked',D.counts.tiers.watchlist+' / '+D.counts.watchlist,'plus '+(D.counts.board-D.counts.tiers.watchlist)+' it leaves out','buildRadar() · boardIssue()')+'<div class="kpi"><div class="t">Blind price vs cap</div>'+blindSVG()+'<div class="d">LOO price vs real cap · ×3 band · ×'+V.loo.miss_x.toFixed(2)+' miss</div><div class="fn">looPreds() · priced_peers</div></div></div>';}
function filteredRows(){const q=S.q.toLowerCase();
const rows=ROWS.filter((r)=>{if(S.verdict!=='ALL'&&econ(r).verdict!==S.verdict)return false;
if(S.tier!=='ALL'&&r.tier!==S.tier)return false;
if(S.cat&&r.category!==S.cat)return false;
if(S.chain&&!(r.chains||[]).includes(S.chain))return false;
if(q&&!(r.name.toLowerCase().includes(q)||r.slug.includes(q)))return false;
return true;});
if(S.sort==='net_hour')rows.sort((a,b)=>econ(b).nph-econ(a).nph||a.rank-b.rank);
return rows;}
function compareStrip(){if(S.compare.length===0)return '';
const rows=S.compare.map((slug)=>ROWS.find((r)=>r.slug===slug)).filter(Boolean).map((r)=>{const e=econ(r);
return '<tr><td><span class="pname">'+esc(r.name)+'</span></td>'+N+''+money(r.implied_value_usd)+'</td>'+N+''+oddsPct(r.odds)+'</td>'+N+''+money(e.nph)+'/h</td><td>'+verdictChip(e.verdict)+'</td></tr>';
}).join('');
return '<div class="compare"><div class="small" style="margin-bottom:4px">Compare '+S.compare.length+'/3 · <a href="#" id="cmp-clear">clear</a></div><table><thead><tr><th>Protocol</th>'+H+'Implied</th>'+H+'Token odds</th>'+H+'Net / hour</th><th>Verdict</th></tr></thead><tbody>'+rows+'</tbody></table></div>';}
function farmFirst(){
const top=ROWS.map((r)=>({r,e:econ(r)})).filter((x)=>x.e.verdict==='FARM').sort((a,b)=>b.e.nph-a.e.nph||a.r.rank-b.r.rank).slice(0,3);
if(!top.length)return '';
return '<div class="ffwrap"><div class="small">Farm first — best net/hour (board by implied value):</div><div class="ffcards">'+top.map((x)=>'<a class="ffcard" href="#detail='+esc(x.r.slug)+'"><span class="ffn">'+esc(x.r.name)+'</span>'+verdictChip(x.e.verdict)+'<span class="ffv">'+money(x.e.nph)+'/h</span>'+SM+'net '+money(x.e.net)+' · odds '+oddsPct(x.r.odds)+(x.r.pays_from_usd!=null?' · pays from '+money(x.r.pays_from_usd):'')+' · rank #'+x.r.rank+'</span></a>').join('')+'</div></div>';}
function boardTable(){const rows=filteredRows();
const body=rows.map((r)=>{const e=econ(r);
const chg=r.change_7d==null?'—':'<span class="'+(r.change_7d>=0?'pos':'neg')+'">'+pct(r.change_7d)+'</span>';
const checked=S.compare.includes(r.slug)?' checked':'';
return '<tr data-slug="'+esc(r.slug)+'"><td><input type="checkbox" class="cmp" data-slug="'+esc(r.slug)+'"'+checked+'></td>'+'<td><span class="rank">'+r.rank+'</span>'+RR+''+r.rank_lo+'–'+r.rank_hi+'</span></td>'+'<td><span class="pname">'+esc(r.name)+'</span>'+tierChip(r.tier)+''+RR+''+esc(r.category||'Other')+' · '+esc(chainsShort(r))+' · 10 steps · '+r.hands_on_hours.toFixed(1)+' h'+(r.pays_from_usd!=null?' · pays from '+money(r.pays_from_usd):' · never pays')+'</span></td>'+''+N+''+money(r.tvl_usd)+'</td>'+N+''+chg+'</td>'+N+''+ageFmt(r.age_days)+'</td>'+''+N+'<span class="oddsbar"><i style="width:'+Math.round(r.odds*100)+'%"></i></span>'+oddsPct(r.odds)+''+RR+''+drivers(r)+'</span></td>'+''+N+''+money(r.if_launches_usd)+'</td>'+''+N+'<b>'+money(r.implied_value_usd)+'</b>'+RR+''+money(r.p25_usd)+'–'+money(r.p75_usd)+'</span></td>'+'<td class="verdictcell">'+verdictChip(e.verdict)+' <span class="net">'+money(e.net)+'</span>'+RR+''+money(e.drop)+' drop − '+money(e.fees)+' fees'+(e.verdict==='WAIT'&&reentry(r)!=null?' · re-entry +'+reentry(r).toFixed(1)+'% TVL':'')+'</span></td>'+''+N+''+money(e.nph)+'</td></tr>';
}).join('');
const tvlSum=rows.reduce((s,r)=>s+r.tvl_usd,0);
const impSum=rows.reduce((s,r)=>s+r.implied_value_usd,0);
return '<div class="boardwrap"><table class="board"><thead><tr><th></th><th># · Range*</th><th>Protocol</th>'+H+'TVL</th>'+H+'7D</th>'+H+'No-token age</th>'+H+'Token odds</th>'+H+'If it launches</th>'+H+'Implied value · P25–P75</th><th>Verdict · net of fees</th><th class="num" id="nh">Net / hour'+(S.sort==='net_hour'?' ↓':'')+'</th></tr></thead><tbody>'+body+'</tbody></table></div>'+'<div class="foot">'+rows.length+' of '+ROWS.length+' rows · '+money(tvlSum)+' TVL · '+money(impSum)+' implied · by '+(S.sort==='net_hour'?'net/hour':'rank')+' · *range = 5–95th pct rank, '+V.bootstrap.n+' refits</div>';}
function verdictCounts(){const c={FARM:0,WAIT:0,MARGINAL:0,SKIP:0};
for(const r of ROWS)c[econ(r).verdict]++;
return c;}
function controlsHTML(){const c=verdictCounts();
const vtab=(k,label)=>'<button data-v="'+k+'"'+(S.verdict===k?' class="on"':'')+'>'+label+'</button>';
const ttab=(k,label)=>'<button data-t="'+k+'"'+(S.tier===k?' class="on"':'')+'>'+label+'</button>';
const cats=[...new Set(ROWS.map((r)=>r.category||'Other'))].sort();
const chainCount={};
for(const r of ROWS)for(const ch of r.chains||[])chainCount[ch]=(chainCount[ch]||0)+1;
const chains=Object.keys(chainCount).sort((a,b)=>chainCount[b]-chainCount[a]).slice(0,24);
return '<div class="controls"><div class="tabs" id="vtabs">'+vtab('ALL','All '+ROWS.length)+vtab('FARM','Farm '+c.FARM)+vtab('WAIT','Wait '+c.WAIT)+vtab('MARGINAL','Marginal '+c.MARGINAL)+vtab('SKIP','Skip '+c.SKIP)+'</div>'+'<div class="tabs" id="ttabs">'+ttab('ALL','All tiers')+ttab('watchlist','Watchlist')+ttab('early','Early (&lt; $50.0M)')+ttab('off-list','Off-list')+'</div>'+'<label>Deposit <select id="dep"><option value="5000"'+(S.dep==='5000'?' selected':'')+'>$5k (default)</option><option value="plan"'+(S.dep==='plan'?' selected':'')+'>plan size 0.02% TVL</option><option value="1000"'+(S.dep==='1000'?' selected':'')+'>$1k fixed</option><option value="10000"'+(S.dep==='10000'?' selected':'')+'>$10k fixed</option></select></label>'+'<label>Drop share <input type="range" id="share" min="1" max="20" step="0.5" value="'+S.share+'"><span class="val" id="sharev">'+S.share.toFixed(1)+'%</span></label>'+'<label>Horizon <input type="range" id="horizon" min="4" max="26" step="1" value="'+S.horizon+'"><span class="val" id="horizonv">'+S.horizon+' wk</span></label></div>'+'<div class="controls"><input type="search" id="q" placeholder="Search name/chain/category (⌘K)" value="'+esc(S.q)+'">'+'<select id="cat"><option value="">All categories</option>'+cats.map((x)=>'<option'+(S.cat===x?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select>'+'<select id="chain"><option value="">All chains</option>'+chains.map((x)=>'<option'+(S.chain===x?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select>'+'<button class="btn" id="reset">Reset</button><button class="btn" id="csv">CSV</button><button class="btn" id="json">JSON</button>'+'<span class="small" id="rowcount"></span><span class="small">⌘K / Ctrl+K search</span></div>';}
function formulaLine(){const cats=V.categories.map((x)=>x.factor);
const curvePart=V.coefs&&V.coefs.curve!=null?' × exp('+V.coefs.curve.toFixed(2)+'·(log(TVL/$100M))²/10)':'';
const catPart=V.category_kept?' × category ×'+Math.min(...cats).toFixed(2)+'–×'+Math.max(...cats).toFixed(2)+' (ridge '+V.shrink_k+')':'';
return '<p class="formula"><b>Implied = value if it launches × token odds.</b> Value = e^'+V.intercept_global.toFixed(2)+' × TVL^'+V.slope_log_tvl.toFixed(2)+curvePart+catPart+' — '+D.counts.train_n+' dated peers, held-out twice (LOO ×'+V.loo.miss_x.toFixed(2)+', WF ×'+V.wf.miss_x.toFixed(2)+'); odds '+O.dated_n+' peers (Brier '+O.tenfold.brier.toFixed(3)+').</p>';}
function boardView(){
app.innerHTML=header('board')+kpis()+formulaLine()+accountingPanel()+evidencePanel()+controlsHTML()+'<div id="ff"></div><div id="cmp"></div><div id="tbl"></div>';
const refresh=()=>{$('ff').innerHTML=farmFirst();
$('tbl').innerHTML=boardTable();
$('cmp').innerHTML=compareStrip();
const c=verdictCounts();
const vt=$$('#vtabs button');
vt[0].textContent='All '+ROWS.length;vt[1].textContent='Farm '+c.FARM;vt[2].textContent='Wait '+c.WAIT;vt[3].textContent='Marginal '+c.MARGINAL;vt[4].textContent='Skip '+c.SKIP;
$('rowcount').textContent=filteredRows().length+' of '+ROWS.length+' rows · '+money(ROWS.reduce((s,r)=>s+r.tvl_usd,0))+' TVL · '+money(D.implied_total_usd)+' implied';
bindTable();
};
const bindTable=()=>{const nh=$('nh');
if(nh)nh.addEventListener('click',()=>{S.sort=S.sort==='net_hour'?'rank':'net_hour';refresh();});
$$('table.board tbody tr').forEach((tr)=>{tr.addEventListener('click',(ev)=>{if(ev.target.classList.contains('cmp'))return;
location.hash='#detail='+tr.dataset.slug;});});
$$('.cmp').forEach((cb)=>cb.addEventListener('change',()=>{
if(cb.checked){if(S.compare.length<3)S.compare.push(cb.dataset.slug);else cb.checked=false;}
else S.compare=S.compare.filter((s)=>s!==cb.dataset.slug);
$('cmp').innerHTML=compareStrip();
bindCompare();
}));
bindCompare();
};
const bindCompare=()=>{const clear=$('cmp-clear');
if(clear)clear.addEventListener('click',(ev)=>{ev.preventDefault();S.compare=[];refresh();});
};
$$('#vtabs button').forEach((b)=>b.addEventListener('click',()=>{S.verdict=b.dataset.v;$$('#vtabs button').forEach((x)=>x.classList.toggle('on',x===b));refresh();}));
$$('#ttabs button').forEach((b)=>b.addEventListener('click',()=>{S.tier=b.dataset.t;$$('#ttabs button').forEach((x)=>x.classList.toggle('on',x===b));refresh();}));
$('dep').addEventListener('change',(e)=>{S.dep=e.target.value;refresh();});
$('share').addEventListener('input',(e)=>{S.share=Number(e.target.value);$('sharev').textContent=S.share.toFixed(1)+'%';refresh();});
$('horizon').addEventListener('input',(e)=>{S.horizon=Number(e.target.value);$('horizonv').textContent=S.horizon+' wk';refresh();});
$('q').addEventListener('input',(e)=>{S.q=e.target.value;refresh();});
$('cat').addEventListener('change',(e)=>{S.cat=e.target.value;refresh();});
$('chain').addEventListener('change',(e)=>{S.chain=e.target.value;refresh();});
$('reset').addEventListener('click',()=>{S.verdict='ALL';S.tier='ALL';S.dep='5000';S.share=7;S.horizon=12;S.q='';S.cat='';S.chain='';S.compare=[];S.sort='rank';boardView();});
$('csv').addEventListener('click',downloadCSV);
$('json').addEventListener('click',downloadJSON);
refresh();}
function download(name,text,type){const a=document.createElement('a');
a.href=URL.createObjectURL(new Blob([text],{type}));
a.download=name;
a.click();
setTimeout(()=>URL.revokeObjectURL(a.href),4000);}
function downloadCSV(){
const lines=['rank,slug,name,category,tvl,odds,if_launches,implied,p25,p75,verdict,net,net_per_hour'];
for(const r of ROWS){const e=econ(r);
lines.push([r.rank,r.slug,'"'+r.name.replace(/"/g,'""')+'"','"'+(r.category||'')+'"',r.tvl_usd,r.odds,r.if_launches_usd,r.implied_value_usd,r.p25_usd,r.p75_usd,e.verdict,e.net.toFixed(2),e.nph.toFixed(2)].join(','));}
download('board.csv',lines.join('\n')+'\n','text/csv');}
function downloadJSON(){
const rows=ROWS.map((r)=>({rank:r.rank,slug:r.slug,name:r.name,category:r.category,tvl_usd:r.tvl_usd,odds:r.odds,if_launches_usd:r.if_launches_usd,implied_value_usd:r.implied_value_usd,p25_usd:r.p25_usd,p75_usd:r.p75_usd,verdict:r.verdict,net_usd:r.net_usd,net_per_hour:r.net_per_hour}));
download('board.json',JSON.stringify({rows},null,1)+'\n','application/json');}
function econX(r,imp,odds,tvl,dep,sharePct){const fees=Math.round(((11+S.horizon)*r.gas_per_tx+1)*100)/100;
const drop=(imp*(sharePct/100)*dep)/(tvl+dep);
const net=drop-fees;
const tbill=(dep*0.04*S.horizon)/52;
const hours=(85+10*S.horizon)/60;
const nph=net/hours;
const change=r.change_7d==null?0:r.change_7d;
let verdict='MARGINAL';
if(net>tbill&&nph>=25&&odds>=0.5&&r.peers_n>=2&&change>-15)verdict='FARM';
else if(net<=0||change<=-25)verdict='SKIP';
else if(change<=-17)verdict='WAIT';
return{fees,drop,net,tbill,hours,nph,verdict};}
const sigmoid=(z)=>1/(1+Math.exp(-z));
function reprice(r,tvlMult,chgPts,addMonths){const tvl=r.tvl_usd*tvlMult;
const curve=V.coefs&&V.coefs.curve!=null?V.coefs.curve*Math.pow(Math.log(tvl/1e8),2)/10:0;
const value=Math.exp(V.intercept_global+V.slope_log_tvl*Math.log(tvl))*r.category_factor*Math.exp(curve);
const raw=Object.assign({},r.odds_raw);
raw.size=Math.log(tvl);
raw.growth=Math.min(100,Math.max(-50,(r.change_7d==null?0:r.change_7d)+chgPts))/100;
raw.age=Math.min(5,raw.age+addMonths/12);
const gAt=(age)=>{let z=O.b0;
for(const t of O.kept_terms)z+=O.beta[t]*(((t==='age'?age:raw[t])-O.mu[t])/O.sd[t]);
return sigmoid(z);
};
const g=gAt(raw.age);
let odds=g;
if(O.kept_terms.includes('age'))odds=g>=0.999?0.02:Math.min(0.97,Math.max(0.02,(gAt(4)-g)/(1-g)));
const baseV=Math.exp(V.intercept_global+V.slope_log_tvl*Math.log(r.tvl_usd))*r.category_factor*Math.exp(V.coefs&&V.coefs.curve!=null?V.coefs.curve*Math.pow(Math.log(r.tvl_usd/1e8),2)/10:0);
const rawN=Object.assign({},r.odds_raw);
const gN=(age)=>{let z=O.b0;
for(const t of O.kept_terms)z+=O.beta[t]*(((t==='age'?age:rawN[t])-O.mu[t])/O.sd[t]);
return sigmoid(z);
};
const g0=gN(rawN.age);
const oddsN=O.kept_terms.includes('age')?(g0>=0.999?0.02:Math.min(0.97,Math.max(0.02,(gN(4)-g0)/(1-g0)))):g0;
const implied=value*(r.if_launches_usd/baseV)*odds*(oddsN>0?r.odds/oddsN:1);
const rank=1+ROWS.filter((x)=>x.slug!==r.slug&&x.implied_value_usd>implied).length;
const e=econX(r,implied,odds,tvl,r.deposit_usd,7);
return{tvl,value:value*(r.if_launches_usd/baseV),odds,implied,rank,e};}
function parseStep(s){const m=/^(.*?) · ([A-Z/]+): (.*) Cost \$([\d.]+) · Time (.+?) · (\d+) tx$/.exec(s);
if(!m)return{when:'',name:'STEP',text:s,cost:'',time:'',tx:''};
return{when:m[1],name:m[2],text:m[3],cost:m[4],time:m[5],tx:m[6]};}
function timingPanel(r){const wait=r.typical_wait_years;const waitNet=wait==null?null:r.modelled_drop_usd-r.fees_usd-r.deposit_usd*0.04*wait;const stress=econX(r,r.p25_usd,r.odds,r.tvl_usd,r.deposit_usd,7);return '<p class="note" style="margin:6px 0 2px">Timing: ever <b>'+oddsPct(r.odds)+'</b> · within 12 wk <b>'+oddsPct(r.odds_12wk)+'</b> · within 1 yr <b>'+oddsPct(r.odds_1y)+'</b> · typical wait <b>'+(wait==null?'over 8 yr':wait.toFixed(2)+' yr')+'</b>'+(waitNet==null?'':' · net then <b>'+money(waitNet)+'</b>')+' · at P25: '+verdictChip(stress.verdict)+' net '+money(stress.net)+'</p>';}
function whatIfPanel(r){
return '<section class="panel"><h2>What-if repricer<span class="r">from stored coefficients, as board.json</span></h2><div class="controls">'+'<label>TVL ×<input type="range" id="wi-tvl" min="0.5" max="2" step="0.1" value="1"><span class="val" id="wi-tvlv">1.0×</span></label>'+'<label>7-day change ±pts<input type="range" id="wi-chg" min="-20" max="20" step="1" value="0"><span class="val" id="wi-chgv">+0</span></label>'+'<label>Months tokenless +<input type="range" id="wi-age" min="0" max="24" step="1" value="0"><span class="val" id="wi-agev">+0 mo</span></label></div>'+'<div id="wi-out"></div></section>';}
function bindWhatIf(r){const out=$('wi-out');
if(!out)return;
const upd=()=>{const tm=Number($('wi-tvl').value);
const cp=Number($('wi-chg').value);
const am=Number($('wi-age').value);
$('wi-tvlv').textContent=tm.toFixed(1)+'×';
$('wi-chgv').textContent=(cp>=0?'+':'')+cp;
$('wi-agev').textContent='+'+am+' mo';
const w=reprice(r,tm,cp,am);
out.innerHTML=kv([['TVL',money(w.tvl)],['Value if it launches',money(w.value)],['Token odds',oddsPct(w.odds)],['Implied value',money(w.implied)],['Rank would be','#'+w.rank+' of '+ROWS.length],['Verdict at $5k / 7%',verdictChip(w.e.verdict)+' net '+money(w.e.net)+' · '+money(w.e.nph)+'/h']],'kv3');
};
['wi-tvl','wi-chg','wi-age'].forEach((id)=>$(id).addEventListener('input',upd));
upd();}
function detailView(slug){const r=ROWS.find((x)=>x.slug===slug);
if(!r){location.hash='#board';return;}
const cell=S.cell&&S.cell.slug===slug?S.cell:{slug,share:7,dep:r.deposit_usd};
const e=econ(r,cell.dep,cell.share);
const abl=(t)=>V.ablation.find((a)=>a.term===t);
const notUsed=V.ablation.filter((a)=>!a.kept&&a.term!=='flat').map((a)=>a.term+' (LOO ×'+a.loo_miss.toFixed(2)+', WF ×'+a.wf_miss.toFixed(2)+')').join('; ');
const peers=r.peers.map((p)=>'<tr><td>'+esc(p.name)+(p.same_category?'':' '+SM+'(other)</span>')+'</td><td>'+esc(p.category||'Other')+'</td>'+N+''+money(p.tvl_usd)+'</td>'+N+''+money(p.mcap_usd)+'</td>'+N+'×'+p.multiple.toFixed(2)+'</td>'+N+'×'+p.loo_multiple.toFixed(2)+' '+SM+'(miss ×'+p.loo_miss_x.toFixed(1)+')</span></td></tr>').join('');
const shares=[3.5,7,14];
const deps=[1000,3000,r.deposit_usd,30000];
const matrix='<table class="matrix"><thead><tr><th>Drop share \\ deposit</th>'+deps.map((d)=>''+H+''+money(d)+'</th>').join('')+'</tr></thead><tbody>'+shares.map((sh)=>'<tr><td>'+sh+'%</td>'+deps.map((d)=>{const ce=econ(r,d,sh);
const pick=cell.share===sh&&cell.dep===d?' pick':'';
return '<td class="c'+ce.verdict[0]+pick+'" data-sh="'+sh+'" data-dep="'+d+'" title="'+ce.verdict+' at this cell">'+money(ce.net)+'</td>';
}).join('')+'</tr>').join('')+'</tbody></table>';
const beShare=e.dep>0?(e.fees/(r.implied_value_usd*(e.dep/(r.tvl_usd+e.dep))))*100:0;
const slice=(e.dep/(r.tvl_usd+e.dep))*100;
const plan='<table class="plan"><thead><tr><th>When</th><th>Step</th>'+H+'Cost</th>'+H+'Time</th>'+H+'Tx</th></tr></thead><tbody>'+r.farm_steps.map((s,i)=>{const p=parseStep(s);
return '<tr><td>'+esc(p.when)+'</td><td><b>'+(i+1)+'. '+esc(p.name)+'</b> '+esc(p.text)+'</td>'+N+'$'+esc(p.cost)+'</td>'+N+''+esc(p.time)+'</td>'+N+''+esc(p.tx)+'</td></tr>';
}).join('')+'</tbody></table>';
app.innerHTML=header('board')+'<p style="margin:4px 0"><a href="#board">← back to the board</a></p>'+'<div class="detail-head"><div><h1>'+esc(r.name)+tierChip(r.tier)+verdictChip(r.verdict)+'<span class="chip">'+esc(r.category||'Other')+'</span></h1><p class="small" style="margin:2px 0 0">'+esc((r.chains||[]).join(', '))+' · listed '+esc(r.listed_at||'not in snapshot')+' · '+ageFmt(r.age_days)+(r.age_unknown?' (unknown age; 1-yr cohort)':'')+' tokenless · rank #'+r.rank+' of '+ROWS.length+' (range '+r.rank_lo+'–'+r.rank_hi+') · farm chain '+esc(r.farm_chain)+' · drivers '+drivers(r)+'</p></div></div>'+detailKpis(r)+'<p class="formula"><b>'+money(r.implied_value_usd)+' implied</b> = '+money(r.if_launches_usd)+' if it launches × '+oddsPct(r.odds)+' odds · rank #'+r.rank+' · '+e.verdict+' net '+money(e.net)+' · '+money(e.nph)+'/h at '+money(e.dep)+'</p>'+'<p class="note" style="margin:2px 0">✓ Recomputed here = board.json. No token recorded ≠ none; odds are peers\' record, not a forecast.</p>'+'<div class="grid2"><div><section class="panel"><h2>1 · Value if it launches<span class="r">ln(value) = Σ coefficient × input</span></h2>'+valTable(r)+'<p class="note">Size LOO ×'+abl('size').loo_miss.toFixed(2)+' · WF ×'+abl('size').wf_miss.toFixed(2)+'; category '+(V.category_kept?'kept (ridge '+V.shrink_k+')':'tested, not kept')+'; '+r.peers_n+' dated peers. Not used: '+esc(notUsed)+'.</p>'+'<h2 style="margin-top:8px">2 · Token odds<span class="r">logit = Σ coefficient × input (z)</span></h2>'+oddsDetailTable(r)+'<h2 style="margin-top:8px">3 · Implied value</h2><p style="margin:2px 0">'+moneyFull(r.if_launches_usd)+' × '+oddsPct(r.odds)+' = <b>'+moneyFull(r.implied_value_usd)+'</b> · rank #'+r.rank+' of '+ROWS.length+' · P25–P75 '+money(r.p25_usd)+'–'+money(r.p75_usd)+' · P10–P90 '+money(r.p10_usd)+'–'+money(r.p90_usd)+'</p></section>'+'<section class="panel"><h2>Nearest priced peers</h2><table><thead><tr><th>Token</th><th>Category</th>'+H+'TVL</th>'+H+'Market cap</th>'+H+'Cap/TVL</th>'+H+'Held-out model ×</th></tr></thead><tbody>'+peers+'</tbody></table>'+(r.risk_notes.length?'<p class="note" style="margin:5px 0 0">'+r.risk_notes.map(esc).join(' ')+'</p>':'')+'</section></div>'+'<div><section class="panel"><h2>On the size curve<span class="r">TVL → · cap ↑ · log–log</span></h2>'+sizeCurveSVG(r)+'<p class="note">Blue dated · amber undated · white rings = 8 nearest peers (table) · line = '+esc(r.category||'Other')+' curve · band P25–P75 · green ring if-launches, dot implied.</p></section>'+'<section class="panel"><h2>Net waterfall<span class="r">'+money(e.dep)+' · '+cell.share+'% · '+S.horizon+' wk</span></h2>'+waterfallSVG(r,e)+kv([['Modelled drop',money(e.drop)],['Net (drop − fees)',money(e.net)],['Excess (stacked)',money(e.drop-e.fees-e.tbill-25*e.hours)],['Pays from (net > 0)',r.pays_from_usd==null?'never at 7%':moneyFull(r.pays_from_usd)],['Clears $25/h from',r.clears25_usd==null?'never at 7%':moneyFull(r.clears25_usd)],['Break-even launch value',r.breakeven_launch_usd==null?'—':money(r.breakeven_launch_usd)],['Farmer slice',slice.toFixed(3)+'%'],['Fees covered above',beShare.toFixed(2)+'%']],'kv3')+'<p class="note" style="margin:4px 0 0">Excess stacks both hurdles (FARM tests separately). Break-evens $5K·7%·12wk; time='+e.hours.toFixed(2)+' h × $25.</p></section></div></div>'+'<section class="panel"><h2>Farm verdict · net of fees</h2><p style="margin:2px 0 6px">'+verdictChip(e.verdict)+' '+esc(r.verdict_reason)+(e.verdict==='WAIT'&&reentry(r)!=null?' Re-entry: TVL +'+reentry(r).toFixed(1)+'% (to '+moneyFull(r.tvl_usd*(1+reentry(r)/100))+') clears the −17% exit.':'')+'</p><div class="grid2"><div>'+kv([['Deposit',moneyFull(e.dep)],['Fees ('+(11+S.horizon)+' tx + withdrawal)',money(e.fees)],['Farm chain',esc(r.farm_chain)+' · $'+r.gas_per_tx.toFixed(2)+'/tx'],['Modelled drop',money(e.drop)],['Net',money(e.net)],['Hands-on',e.hours.toFixed(2)+' h'],['Net per hour',money(e.nph)],['T-bill on the deposit',money(e.tbill)],['Drop if it launches',money(e.dropIf)],['Exit below TVL',moneyFull(r.exit_tvl_usd)],['Scenario',cell.share+'% · '+S.horizon+' wk']],'kv3')+'<p class="note" style="margin:4px 0 0">Stacked hurdle '+money(e.fees+e.tbill+25*e.hours)+' vs drop '+money(e.drop)+'. FARM separately: net '+money(e.net)+' vs T-bill '+money(e.tbill)+'; '+money(e.nph)+'/h vs $25.</p></div><div>'+'<p class="note" style="margin:0 0 4px">Pick a cell — net by share × deposit:</p>'+matrix+timingPanel(r)+'</div></div></section>'+whatIfPanel(r)+'<section class="panel"><h2>Farm plan — 10 steps</h2>'+plan+'</section>';
$$('.matrix td[data-sh]').forEach((td)=>td.addEventListener('click',()=>{S.cell={slug,share:Number(td.dataset.sh),dep:Number(td.dataset.dep)};
detailView(slug);
}));
bindWhatIf(r);}
function peersScatter(){const pts=D.priced_peers;
const W=900,H=330,L=48,B=30,T=8,R=24;
const lo=Math.min(...pts.map((p)=>Math.min(p.mcap_usd,p.curve_says_usd)));
const hi=Math.max(...pts.map((p)=>Math.max(p.mcap_usd,p.curve_says_usd)));
const a=Math.floor(Math.log10(lo)),b=Math.ceil(Math.log10(hi));
const m=mkLog(W,H,L,B,T,R,a,b,a,b);
let s='<svg width="100%" viewBox="0 0 '+W+' '+H+'">'+m.s;
const d3=Math.log10(3);
s+='<line x1="'+m.X(a)+'" y1="'+m.Y(a)+'" x2="'+m.X(b)+'" y2="'+m.Y(b)+'" stroke="#7cc4ff" stroke-width="2"/>';
s+='<line x1="'+m.X(a)+'" y1="'+m.Y(a+d3)+'" x2="'+m.X(b-d3)+'" y2="'+m.Y(b)+'" stroke="#71879e" stroke-dasharray="4 4"/>';
s+='<line x1="'+m.X(a+d3)+'" y1="'+m.Y(a)+'" x2="'+m.X(b)+'" y2="'+m.Y(b-d3)+'" stroke="#71879e" stroke-dasharray="4 4"/>';
for(const p of pts)s+='<circle cx="'+m.X(Math.log10(p.curve_says_usd)).toFixed(1)+'" cy="'+m.Y(Math.log10(p.mcap_usd)).toFixed(1)+'" r="3" fill="'+(p.dated?'#4f9be0':'#e8a33d')+'" fill-opacity="0.75"><title>'+esc(p.name)+' · paid/curve ×'+p.paid_curve.toFixed(2)+'</title></circle>';
return s+'</svg>';}
function peersView(){const pts=D.priced_peers;
const dated=pts.filter((p)=>p.dated);
const within3=dated.filter((p)=>p.loo_miss_x<=3).length;
const body=pts.map((p)=>'<tr><td><span class="pname">'+esc(p.name)+'</span>'+(p.dated?'':' '+SM+'(undated)</span>')+'</td><td>'+esc(p.category)+'</td>'+N+''+money(p.tvl_usd)+'</td>'+N+''+money(p.mcap_usd)+'</td>'+N+''+money(p.curve_says_usd)+'</td>'+N+'×'+p.paid_curve.toFixed(2)+'</td>'+N+''+(p.loo_miss_x==null?'—':'×'+p.loo_miss_x.toFixed(2))+'</td></tr>').join('');
app.innerHTML=header('peers')+'<section class="panel"><h2>Priced peers: what the curve learned from<span class="r">'+pts.length+' priced comps · '+dated.length+' dated carry the fit · '+within3+'/'+dated.length+' within ×3 held-out</span></h2>'+peersScatter()+'<p class="note">Curve says (x) vs real cap (y) · dashed ×3 · amber undated (never fitted). Miss = LOO.</p></section>'+'<section class="panel"><div class="boardwrap"><table class="board"><thead><tr><th>Token</th><th>Category</th>'+H+'TVL</th>'+H+'Real cap</th>'+H+'Curve says</th>'+H+'Paid / curve</th>'+H+'Held-out miss</th></tr></thead><tbody>'+body+'</tbody></table></div></section>';}
function scatterSVG(){const pts=V.scatter;
const W=900,H=282,L=48,B=30,T=8,R=24;
const xs=pts.map((p)=>Math.log10(p.tvl_usd));
const ys=pts.map((p)=>Math.log10(p.mcap_usd));
const x0=Math.floor(Math.min(...xs)),x1=Math.ceil(Math.max(...xs));
const y0=Math.floor(Math.min(...ys)),y1=Math.ceil(Math.max(...ys));
const m=mkLog(W,H,L,B,T,R,x0,x1,y0,y1);
const topCat=V.categories.length?V.categories[0].category:'';
const fitY=(logTvl)=>(V.intercept_global+V.slope_log_tvl*logTvl*Math.LN10)/Math.LN10;
const flatY=(logTvl)=>logTvl+Math.log10(V.baseline_multiple);
let s='<svg width="100%" viewBox="0 0 '+W+' '+H+'">'+m.s;
s+='<line x1="'+m.X(x0)+'" y1="'+m.Y(fitY(x0))+'" x2="'+m.X(x1)+'" y2="'+m.Y(fitY(x1))+'" stroke="#7cc4ff" stroke-width="2"/>';
s+='<line x1="'+m.X(x0)+'" y1="'+m.Y(flatY(x0))+'" x2="'+m.X(x1)+'" y2="'+m.Y(flatY(x1))+'" stroke="#71879e" stroke-width="1" stroke-dasharray="5 4"/>';
for(const p of pts){const same=p.category===topCat;
s+='<circle cx="'+m.X(Math.log10(p.tvl_usd)).toFixed(1)+'" cy="'+m.Y(Math.log10(p.mcap_usd)).toFixed(1)+'" r="3" fill="'+(same?'#e8a33d':'#4f9be0')+'" fill-opacity="0.75"><title>'+esc(p.slug)+' · '+esc(p.category)+'</title></circle>';}
return s+'</svg>';}
function categoryBars(){const cats=V.categories.slice(0,18);
const maxAbs=Math.max(...cats.map((c)=>Math.abs(c.offset)).concat([0.1]));
return '<div class="bars">'+cats.map((c)=>{const w=(Math.abs(c.offset)/maxAbs)*50;
const left=c.offset>=0?50:50-w;
return '<div class="barrow"><span class="bl">'+esc(c.category)+' (n='+c.n+')</span><span class="bt"><span class="bf'+(c.offset<0?' neg':'')+'" style="left:'+left+'%;width:'+w+'%"></span></span><span class="bv">×'+c.factor.toFixed(2)+'</span></div>';
}).join('')+'</div><p class="note">Ridge '+V.shrink_k+' (n/(n+K)): '+(V.category_kept?'kept, lower miss in both tests.':'not kept; global curve ×1.00.')+' K tried: '+V.shrink_k_tried.map((k)=>'K='+k.k+' ×'+k.loo_miss.toFixed(2)+'/×'+k.wf_miss.toFixed(2)).join(' · ')+'.</p>';}
function methodView(){
const folds=V.folds.map((f)=>'<tr><td>Fold '+f.fold+' (n='+f.n_test+')</td>'+N+''+f.baseline.rmsle.toFixed(3)+'</td>'+N+''+f.model.rmsle.toFixed(3)+'</td>'+N+''+f.baseline.median_ape_pct.toFixed(1)+'%</td>'+N+''+f.model.median_ape_pct.toFixed(1)+'%</td>'+N+''+f.model.r2_log.toFixed(3)+'</td></tr>').join('');
const calib=O.calibration.map((c)=>'<tr><td>Quintile '+c.bucket+'</td>'+N+''+c.n+'</td>'+N+''+Math.round(c.mean_pred*100)+'%</td>'+N+''+Math.round(c.observed*100)+'%</td></tr>').join('');
const cohort=O.cohort.map((c)=>'<tr><td>'+esc(c.label)+'</td>'+N+''+c.n+'</td>'+N+''+c.tokenised+'</td>'+N+''+Math.round(c.f*100)+'%</td></tr>').join('');
const betaRows=Object.keys(O.beta).map((t)=>'<tr><td>'+esc(t)+'</td>'+N+''+(O.beta[t]>=0?'+':'')+O.beta[t].toFixed(3)+'</td></tr>').join('');
const integrity=D.integrity.map((c)=>'<tr><td>'+(c.pass?'✓':'✗')+' '+esc(c.label)+'</td><td>'+esc(c.detail)+'</td></tr>').join('');
app.innerHTML=header('method')+'<div class="grid2"><section class="panel"><h2>Size curve and fitted line</h2>'+scatterSVG()+'<p class="note">cap vs TVL (log–log) · '+V.scatter.length+' dated peers · blue fitted · dashed flat · amber '+esc(V.categories.length?V.categories[0].category:'')+'. log(mcap)='+V.intercept_global.toFixed(3)+' + '+V.slope_log_tvl.toFixed(3)+'·logTVL; doubling TVL ×'+Math.pow(2,V.slope_log_tvl).toFixed(2)+'. WF ≤'+esc(V.wf.boundary)+' train n='+V.wf.n_train+', test n='+V.wf.n_test+'; halves ×'+V.wf_halves.h1.miss_x.toFixed(2)+'/×'+V.wf_halves.h2.miss_x.toFixed(2)+' (newest harder). Bands pooled LOO+WF residuals.</p></section>'+'<section class="panel"><h2>Category offsets ('+(V.category_kept?'kept':'tested')+')</h2>'+categoryBars()+'</section></div>'+'<section class="panel"><h2>Token odds: cohort, calibration, β</h2><div class="grid2" style="margin:0"><div><table><thead><tr><th>Age bucket</th>'+H+'Dated peers</th>'+H+'Record a token</th>'+H+'F(age)</th></tr></thead><tbody>'+cohort+'</tbody></table>'+'<p class="note">Fmax '+Math.round(O.f_max*100)+'% (≥4yr). Odds condition on tokenless so far; unknown age = 1-yr cohort.</p></div>'+'<div><table><thead><tr><th>Calibration (held-out)</th>'+H+'n</th>'+H+'Mean predicted</th>'+H+'Observed</th></tr></thead><tbody>'+calib+'</tbody></table>'+'<table style="margin-top:6px"><thead><tr><th>Odds term (logits, standardised)</th>'+H+'β</th></tr></thead><tbody>'+betaRows+'</tbody></table></div></div></section>'+'<div class="grid2"><section class="panel"><h2>Two-fold RMSLE (kept)</h2><table><thead><tr><th>Fold</th>'+H+'RMSLE baseline</th>'+H+'RMSLE model</th>'+H+'Median APE base</th>'+H+'Median APE model</th>'+H+'R² log</th></tr></thead><tbody>'+folds+'</tbody></table>'+'<p class="note">Noise control: held-out R² '+V.noise.folds.map((f)=>f.r2_log.toFixed(3)).join(' / ')+' ('+(V.noise.pass?'PASS':'FAIL')+'). In-sample R² '+V.train_r2_log.toFixed(2)+' reported, never selected on.</p>'+'<h2 style="margin-top:10px">Verdict rule</h2><p class="note">FARM iff net &gt; T-bill AND net/hour ≥ $25 AND odds ≥ 50% AND ≥2 peers AND 7d &gt; −15%. SKIP iff net ≤ 0 OR 7d ≤ −25%. WAIT iff net &gt; 0 AND −25% &lt; 7d ≤ −17% (past the exit line; watch plan until TVL is back above the exit level). Else MARGINAL, binding number named. Default $5,000, 7%, 12 wk; fees 23 tx cheapest-chain gas + $1; exit TVL −17%.</p><h2 style="margin-top:10px">Honest limits</h2><ul class="limits"><li>Implied is a model claim from one snapshot ('+esc(D.as_of)+'), fitted on '+D.counts.train_n+' dated peers: priced as if it tokenised like peers, which many never do.</li><li>Range held '+Math.round(V.coverage.wf.inside2575_pct)+'% / '+Math.round(V.coverage.wf.inside1090_pct)+'% WF — wide because peer multiples are.</li><li>Odds are peers\' record, not a forecast. TVL can be rented; 7-day change is thin; some listing dates missing.</li><li>Plans assume a token rewards activity — read protocol\'s terms; never pay to claim.</li></ul></section>'+'<section class="panel"><h2>Integrity checks</h2><table><tbody>'+integrity+'</tbody></table>'+'</section></div>';}
function farmBookCompute(){
const farm=ROWS.filter((r)=>econ(r).verdict==='FARM').map((r)=>({r,e:econ(r)})).sort((a,b)=>b.e.nph-a.e.nph||a.r.rank-b.r.rank);
const entries=[];
let remaining=S.budget;
for(const{r,e}of farm){const alloc=Math.min(e.dep,remaining);
if(alloc<500)continue;
const drop=Math.round(((r.implied_value_usd*(S.share/100)*alloc)/(r.tvl_usd+alloc))*100)/100;
const net=Math.round((drop-e.fees)*100)/100;
entries.push({r,alloc,drop,fees:e.fees,net,nph:net/e.hours,hours:e.hours});
remaining-=alloc;}
const totals={
allocated:entries.reduce((s,x)=>s+x.alloc,0),drop:entries.reduce((s,x)=>s+x.drop,0),fees:entries.reduce((s,x)=>s+x.fees,0),net:entries.reduce((s,x)=>s+x.net,0),hours:entries.reduce((s,x)=>s+x.hours,0),tbill:(S.budget*0.04*S.horizon)/52,};
totals.nph=totals.hours>0?totals.net/totals.hours:0;
return{entries,totals};}
function matrixSVG(){const W=900,H=390,L=48,B=30,T=10,R=22;
const ys=ROWS.map((r)=>Math.log10(r.implied_value_usd));
const y0=Math.floor(Math.min(...ys)),y1=Math.ceil(Math.max(...ys));
const X=(o)=>L+o*(W-L-R);
const Y=(v)=>H-B-((v-y0)/(y1-y0))*(H-B-T);
const color={FARM:'#3fae7a',WAIT:'#5b8fd6',MARGINAL:'#e8a33d',SKIP:'#b0524a'};
let s='<svg width="100%" viewBox="0 0 '+W+' '+H+'">';
for(let gx=0;gx<=100;gx+=25)s+='<line class="gridline" x1="'+X(gx/100)+'" y1="'+T+'" x2="'+X(gx/100)+'" y2="'+(H-B)+'" stroke-dasharray="2 3"/><text x="'+X(gx/100)+'" y="'+(H-B+14)+'" text-anchor="middle">'+gx+'%</text>';
for(let gy=y0;gy<=y1;gy++)s+='<line class="gridline" x1="'+L+'" y1="'+Y(gy)+'" x2="'+(W-R)+'" y2="'+Y(gy)+'" stroke-dasharray="2 3"/><text x="'+(L-5)+'" y="'+(Y(gy)+3)+'" text-anchor="end">'+money(Math.pow(10,gy))+'</text>';
for(const r of ROWS){const rad=2+Math.log10(Math.max(1,r.tvl_usd/1e6));
s+='<circle cx="'+X(r.odds).toFixed(1)+'" cy="'+Y(Math.log10(r.implied_value_usd)).toFixed(1)+'" r="'+rad.toFixed(1)+'" fill="'+color[econ(r).verdict]+'" fill-opacity="0.7"><title>'+esc(r.name)+' · '+money(r.implied_value_usd)+' · '+oddsPct(r.odds)+'</title></circle>';}
const labels=ROWS.slice(0,5).map((r)=>({name:r.name,x:X(r.odds),py:Y(Math.log10(r.implied_value_usd)),odds:r.odds}));
labels.sort((a,b)=>a.py-b.py);
let nextY=T+9;
for(const l of labels){l.ly=Math.max(l.py-4,nextY);
nextY=l.ly+13;}
for(const l of labels){const anchor=l.odds>0.78?'end':'start';
const dx=anchor==='end'?-7:7;
s+='<line x1="'+l.x.toFixed(1)+'" y1="'+l.py.toFixed(1)+'" x2="'+(l.x+dx).toFixed(1)+'" y2="'+(l.ly-3).toFixed(1)+'" stroke="#71879e" stroke-width="0.6"/>';
s+='<text class="lbl" x="'+(l.x+dx).toFixed(1)+'" y="'+l.ly.toFixed(1)+'" text-anchor="'+anchor+'">'+esc(l.name)+'</text>';}
s+='</svg>';
return s;}
function bookPanels(){const bookNet=(share)=>{
const farm=ROWS.filter((r)=>econ(r,null,share).verdict==='FARM').map((r)=>({r,e:econ(r,null,share)})).sort((a,b)=>b.e.nph-a.e.nph||a.r.rank-b.r.rank);
let rem=S.budget;let net=0;let n=0;
for(const{r,e}of farm){const alloc=Math.min(e.dep,rem);
if(alloc<500)continue;
net+=(r.implied_value_usd*(share/100)*alloc)/(r.tvl_usd+alloc)-e.fees;
rem-=alloc;n++;}
return{net,n};
};
const sens=[3.5,7,14].map((sh)=>{const b=bookNet(sh);return '<tr><td>'+sh+'% share</td>'+N+''+b.n+'</td>'+N+''+money(b.net)+'</td></tr>';}).join('');
const byCat={};
for(const r of ROWS){const c=r.category||'Other';
byCat[c]=byCat[c]||{FARM:0,WAIT:0,MARGINAL:0,SKIP:0};
byCat[c][econ(r).verdict]++;}
const catRows=Object.keys(byCat).sort((a,b)=>byCat[b].FARM-byCat[a].FARM||a.localeCompare(b)).slice(0,10).map((c)=>'<tr><td>'+esc(c)+'</td>'+N+''+byCat[c].FARM+'</td>'+N+''+byCat[c].WAIT+'</td>'+N+''+byCat[c].MARGINAL+'</td>'+N+''+byCat[c].SKIP+'</td></tr>').join('');
return '<div class="grid2"><section class="panel"><h2>Sensitivity: drop share</h2><table><thead><tr><th>Scenario</th>'+H+'Funded</th>'+H+'Book net</th></tr></thead><tbody>'+sens+'</tbody></table><p class="note">Same budget/order; 7% = book above.</p></section>'+'<section class="panel"><h2>Verdicts by category (top 10)</h2><table><thead><tr><th>Category</th>'+H+'FARM</th>'+H+'WAIT</th>'+H+'MARGINAL</th>'+H+'SKIP</th></tr></thead><tbody>'+catRows+'</tbody></table></section></div>';}
function farmbookView(){const render=()=>{const{entries,totals}=farmBookCompute();
const body=entries.map((x)=>'<tr data-slug="'+esc(x.r.slug)+'"><td>'+x.r.rank+'</td><td><span class="pname">'+esc(x.r.name)+'</span></td>'+N+''+money(x.alloc)+'</td>'+N+''+oddsPct(x.r.odds)+'</td>'+N+''+money(x.r.implied_value_usd)+'</td>'+N+''+money(x.drop)+'</td>'+N+''+money(x.fees)+'</td>'+N+''+money(x.net)+'</td>'+N+''+money(x.nph)+'</td></tr>').join('');
$('book').innerHTML=
'<table class="board"><thead><tr><th>Rank</th><th>Protocol</th>'+H+'Allocation</th>'+H+'Odds</th>'+H+'Implied</th>'+H+'Modelled drop</th>'+H+'Fees</th>'+H+'Net</th>'+H+'Net / hour</th></tr></thead><tbody>'+(body||'<tr><td colspan="9" class="small">No FARM row fits this budget at this scenario.</td></tr>')+'</tbody></table>'+kv([['Allocated',moneyFull(totals.allocated)+' of '+moneyFull(S.budget)],['Modelled drop',money(totals.drop)],['Fees',money(totals.fees)],['Net',money(totals.net)],['Hands-on',totals.hours.toFixed(2)+' h'],['Net per hour',money(totals.nph)],['T-bill on the budget',money(totals.tbill)],['Net minus T-bill',money(totals.net-totals.tbill)]],'kv4');
$$('#book tbody tr[data-slug]').forEach((tr)=>tr.addEventListener('click',()=>{location.hash='#detail='+tr.dataset.slug;}));
};
app.innerHTML=header('farmbook')+'<section class="panel"><h2>Farm book<span class="r">FARM by net/hour until budget ends</span></h2>'+'<div class="controls"><label>Budget <input type="range" id="budget" min="1000" max="50000" step="500" value="'+S.budget+'"><span class="val" id="budgetv">'+moneyFull(S.budget)+'</span></label>'+''+SM+'Scenario: '+S.share.toFixed(1)+'% share · '+S.horizon+' wk · deposit '+(S.dep==='plan'?'plan size':money(Number(S.dep)))+' (set on board)</span></div><div id="book"></div></section>'+'<section class="panel"><h2>Matrix: odds against implied value</h2>'+matrixSVG()+'<p class="note">odds (x) vs implied (y) · size ∝ log TVL · colour verdict · top five labelled</p></section>'+bookPanels();
$('budget').addEventListener('input',(e)=>{S.budget=Number(e.target.value);$('budgetv').textContent=moneyFull(S.budget);render();});
render();}
function route(){const h=location.hash||'#board';
if(h==='#farm'){S.verdict='FARM';S.sort='net_hour';
S.compare=ROWS.filter((r)=>econ(r).verdict==='FARM').sort((a,b)=>econ(b).nph-econ(a).nph||a.rank-b.rank).slice(0,3).map((r)=>r.slug);
boardView();
}else if(h.startsWith('#detail='))detailView(decodeURIComponent(h.slice('#detail='.length)));
else if(h==='#peers')peersView();
else if(h==='#method')methodView();
else if(h==='#farmbook')farmbookView();
else boardView();
app.setAttribute('aria-busy','false');
window.scrollTo(0,0);}
document.addEventListener('keydown',(e)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();const go=()=>{const q=$('q');if(q){q.focus();q.select();}};if($('q'))go();else{location.hash='#board';setTimeout(go,60);}}});
window.addEventListener('hashchange',route);
route();
})();
