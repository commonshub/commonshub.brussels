const main=document.querySelector('main'),months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov'.split(' '),rooms={ostrom:'Ostrom',coworking:'Coworking',satoshi:'Satoshi',angel:'Angel',mushroom:'Mush Room',phonebooth:'Phonebooth'},[old,now]=data,photos=[8,5,0,1,3,4,2,10,12,16],caps=['October · A full house','December · Plant care','December · Gathering together','December · Cleaning up','December · After dark','December · In the kitchen','December · Outside the Hub','October · A conversation','October · Open coworking','June · Potted plants'],escapeText=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;'),keys=Object.keys,count=o=>o?keys(o[1]).length:0
const communityFilters=['Multiple months','All','Both years','Only this year']
let pic=0,mode=1,filter,query,current
const badge='<svg class=badge viewBox="0 0 200 200"><polygon fill="#d6ed83" points="'+Array.from({length:40},(_,i)=>{let r=i%2?87:100;return [100+r*Math.sin(i*Math.PI/20),100+r*Math.cos(i*Math.PI/20)].join(',')}).join(' ')+'"/><text x="100" y="118" text-anchor="middle" font-size="54" font-weight="bold" letter-spacing="-3">2026</text></svg>'
function album(){return '<button class="photo big" onclick="showPhoto(pic)"><img src="/2026/report/'+photos[pic]+'.webp" alt="'+caps[pic]+'"></button><button class="photo little" onclick="showPhoto((pic+1)%10)"><img src="/2026/report/'+photos[(pic+1)%10]+'.webp" alt="'+caps[(pic+1)%10]+'"></button>'+badge+'<div class=controls><button onclick="turn(-1)" aria-label="Previous photo">‹</button><button onclick="turn(1)">Next photo</button></div>'}
function turn(n){pic=(pic+n+10)%10;document.querySelector('.album').innerHTML=album()}
function showPhoto(i){inside.innerHTML='<img src="/2026/report/'+photos[i]+'.webp" alt="'+caps[i]+'"><div class=row>'+caps[i]+'<button onclick="showPhoto('+(i+1)%10+')">Next photo</button></div>';modal.showModal()}
const intro='<div class=label>Jan – Nov 2026　 /　 vs 2025</div>'
function year(){
  main.innerHTML=`<div class="hero front">
    <div><div class="label">51 rue de la Madeleine · Brussels</div>
      <h1>A year<br>in <em>common</em></h1>
      <p>What does it take to keep the Hub open? Some days it’s a Saturday afternoon spent on the accounts. Other days it’s getting there first, putting the coffee on and opening the door for the next person.</p>
      <div class="chapter-links"><a href="#yearbook/praise">Read the thank-yous ↓</a><a href="#yearbook/vision">Our hopes for 2027 ↓</a></div>
    </div><div class="album">${album()}</div>
  </div>
  ${praiseBook.view()}
  ${story()}
  <div class="year-period">${intro}</div>${stats()}${graph()}
  <section class="section"><h2>Between gatherings</h2><p>A few moments from the community archive, including December. Tap a photo to see it in full.</p>
    <div class="grid">${photos.map((p,i)=>`<button onclick="showPhoto(${i})"><img loading="lazy" src="/2026/report/${p}.webp" alt="${caps[i]}">${caps[i]}</button>`).join('')}</div>
    <div class="row"><a href="https://commonshub.brussels/2026/photos">Full photo archive</a><button onclick="location.hash='rooms'">Explore the rooms</button></div>
  </section>
  ${nextYear()}`
  praiseBook.bind()
  compare(now.m.indexOf(Math.max(...now.m)))
}
function community(){
  mode=1
  filter=communityFilters[0]
  query=''
  main.innerHTML='<div class=section>'+intro+'<h1 style="font-size:clamp(50px,7vw,100px)">Who shared <em>the space?</em></h1><p>'+common+' organisations paid for rooms in both years. Explore their rentals and download a year card. Hosts can differ from payers, and groups using space for free are missing here.</p></div>'+stats(true)+'<div class=section><div class=row><input type=search placeholder="Find an organisation" aria-label="Find an organisation" oninput="query=this.value;renderOrganisations()"><div class=row id=years></div></div><div class=row style="margin:18px 0" id=filters></div><p id=result></p><div class=people id=people></div></div>'
  renderOrganisations()
}
function renderOrganisations(){
  years.innerHTML=[1,0].map(y=>`<button class="${mode===y?'on':''}" aria-pressed="${mode===y}" onclick="mode=${y};renderOrganisations()">${2025+y}</button>`).join('')
  filters.innerHTML=communityFilters.map(f=>`<button class="${filter===f?'on':''}" aria-pressed="${filter===f}" onclick="filter=this.textContent;renderOrganisations()">${f}</button>`).join('')
  const o=data[mode].o,other=data[1-mode].o,search=query.trim().toLowerCase()
  const ids=keys(o).filter(id=>{
    if(!o[id][0].toLowerCase().includes(search))return false
    if(filter==='Multiple months')return count(o[id])>1
    if(filter==='Both years')return !!other[id]
    if(filter==='Only this year')return !other[id]
    return true
  }).sort((a,b)=>count(o[b])-count(o[a])||o[a][0].localeCompare(o[b][0]))
  result.textContent=`${ids.length} ${ids.length===1?'organisation':'organisations'} · Each orange dot marks the bill month of a room rental with a confirmed payment.`
  people.innerHTML=ids.map(id=>{
    const [name,rentals]=o[id]
    const dots=months.map((m,i)=>`<i title="${m}" class="${rentals[String(i+1).padStart(2,0)]?'active':''}"></i>`).join('')
    return `<button onclick="card('${id}')"><b>${escapeText(name)}</b><div><div class="dots">${dots}</div><small>${count(o[id])} mo · ${other[id]?'Both years':2025+mode}</small></div></button>`
  }).join('')||'Try a shorter name or another filter.'
}

const el=id=>document.getElementById(id)
const num=n=>n.toLocaleString('en-GB',{maximumFractionDigits:3})
const pct=(n,b)=>b===0?'—':(n>b?'+':'')+String(Math.round(100*(n/b-1))).replace('-','−')+'%'
const seconds=spans=>spans.reduce((sum,[a,b])=>sum+b-a,0)
const duration=s=>[s>=3600?num(Math.floor(s/3600))+' h':'',s%3600?(Math.floor(s/60)%60)+' min':''].filter(Boolean).join(' ')||'0 h'
const two=n=>String(n).padStart(2,'0')
const dayName=d=>Number(d.slice(3))+' '+months[Number(d.slice(0,2))-1]
const amount=(k,v)=>(v<0?'−':'')+(['issued','burned'].includes(k)?num(Math.abs(v))+' CHT':'€'+Math.abs(v).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2}))
const allRooms=keys(rooms)
const roomKeys=k=>k==='all'?allRooms:[k]
function dayTotals(k){
  const res={}
  for(const name of roomKeys(k)){
    for(const [d,spans] of Object.entries(now.spaces[name]))res[d]=(res[d]||0)+seconds(spans)
  }
  return res
}
const totals=Object.fromEntries(['all',...allRooms].map(k=>[k,dayTotals(k)]))
const total=k=>Object.values(totals[k]).reduce((a,b)=>a+b,0)
const common=keys(now.o).filter(id=>old.o[id]).length
const recurring=y=>Object.values(y.o).filter(o=>count(o)>1).length
function stats(peopleOnly=false){
  const stat=(name,value,before)=>`<article><b>${name}</b><strong>${value}</strong><div><span class="delta">${pct(value,before)}</span> ${before} in 2025</div></article>`
  return `<div class="stats">${peopleOnly?`<article><b>Paid in both years</b><strong>${common}</strong><div>January to November</div></article>`:`<article><b>Room-hours booked</b><strong>${num(Math.round(total('all')/3600))}</strong><div><a href="#rooms">${keys(totals.all).length} days with bookings ↗</a></div></article>`}
    ${stat('Paying organisations',keys(now.o).length,keys(old.o).length)}
    ${stat('Rentals in multiple months',recurring(now),recurring(old))}</div>`
}
const events=[
 ['03-08','ostrom','SheBuilds hackathon'],
 ['07-31','coworking','Open Community Potluck Lunch'],
 ['08-20','mushroom','PyLadies Brussels'],
 ['08-26','ostrom','Innerpreneurs Summer Gathering'],
 ['11-30','ostrom','Brussels AGI Collective · Europe’s Role in a Transforming AI World']
]
// The marks lead to the hosts. Links in the text lead to a specific gathering or project.
const hostMarks={
  citizen:['Citizenfund','citizenfund.svg','https://citizenfund.coop/'],
  steward:['Steward-owned','steward-owned.png','https://www.steward-owned.be/'],
  inner:['Innerpreneurs','innerpreneurs.webp','https://www.innerpreneurs.org/en'],
  ted:['TEDxBrussels','tedxbrussels.svg','https://en.tedxbrussels.com/'],
  films:['Imaginaire Politique','imaginaire-politique.png','https://www.youtube.com/@Imaginairepolitique'],
  money:['Monetary Diversity','monetary-diversity.png','https://www.monetarydiversity.org/'],
  wolves:['Weaving Wolves','weaving-wolves.png','https://www.weavingwolves.earth/'],
  agi:['Brussels AGI Collective','brussels-agi.svg','https://agicollective.eu/'],
  school:['The School for Moral Ambition','school-for-moral-ambition.png','https://www.moralambition.org/']
}
function hostArt(...ids){
  return `<div class="host-art">${ids.map(id=>{
    const [name,file,url]=hostMarks[id]
    return `<a class="host-mark host-${id}" href="${url}" title="${name}"><img src="/2026/report/hosts/${file}" alt="${name}"></a>`
  }).join('')}</div>`
}
function story(){
  return `<section class="section hosts" id="hosts" tabindex="-1" aria-labelledby="hosts-title">
    <h2 id="hosts-title">One address, many hosts</h2>
    <article class="host-story">
      <div class="host-copy">
        <h3>Putting the mission first</h3>
        <p>At a <a href="https://www.eventbrite.be/e/soiree-du-citizenfund-tickets-2002932920282">Citizenfund evening</a>, members met the people behind three local projects and could vote on which to back. Together, they invest their savings in cooperatives and businesses with a social mission.</p>
        <p><a href="https://www.steward-owned.be/events/legal-dec26">Steward-owned</a> ran workshops on protecting a company’s purpose when it changes hands. At the <a href="https://www.innerpreneurs.org/en/summer-gathering-2026">Innerpreneurs summer gathering</a> in <a href="#rooms/ostrom/08-26">Ostrom</a>, a banker and two founders shared how they put mission before profit.</p>
      </div>
      ${hostArt('citizen','steward','inner')}
    </article>
    <article class="host-story">
      <div class="host-copy">
        <h3>Behind the scenes</h3>
        <p>Before they stepped on stage, <a href="https://www.linkedin.com/company/tedxbrussels/posts/?feedView=all">TEDxBrussels speakers</a> rehearsed their talks in our rooms. The organisers planned the event here, too.</p>
        <p>We also welcomed two groups of storytellers. <a href="https://growfunding.be/fr/projects/imaginairepolitique">Imaginaire Politique</a> makes short films about how we can shape democracy between elections. <a href="https://www.monetarydiversity.org/modi-ii">Monetary Diversity</a> explores what happens when communities create their own currencies.</p>
      </div>
      ${hostArt('ted','films','money')}
    </article>
    <article class="host-story">
      <div class="host-copy">
        <h3>Questions we took home</h3>
        <p>Can you trust a chatbot that sounds like a friend? <a href="https://luma.com/commons-73bq">Weaving Wolves</a> invited Mieke De Ketelaere to talk it over with us.</p>
        <p>At a meetup with <a href="https://luma.com/b54auyy3">The School for Moral Ambition</a>, we asked where a donation could do the most good.</p>
        <p>For its monthly meetup in <a href="#rooms/ostrom/11-30">Ostrom on 30 November</a>, the <a href="https://luma.com/varcht8f">Brussels AGI Collective</a> invited MEP Reinier van Lanschot to discuss Europe’s role in a transforming AI world.</p>
      </div>
      ${hostArt('wolves','agi','school')}
    </article>
    <div class="row host-more"><a href="#communities">Meet the organisations</a><a href="#economy">Explore yin &amp; yang</a></div>
  </section>`
}
const legend='<div class="legend"><b>2025</b><b>2026</b></div>'
function bars(a,b,fmt=num){
  const max=Math.max(1,...a,...b)
  return legend+'<div class="chart">'+a.map((v,i)=>{
    const label=(months[i]||'Dec')+' · '+fmt(v)+' in 2025, '+fmt(b[i])+' in 2026'
    return `<button title="${label}" aria-label="${label}" onclick="compare(${i})"><span class="pair"><i style="height:${v/max*100}%"></i><i style="height:${b[i]/max*100}%"></i></span>${months[i]||'Dec'}</button>`
  }).join('')+'</div><div class="note" id="detail" aria-live="polite"></div>'
}
function graph(){
  const peak=Math.max(...now.m)
  const busiest=months.flatMap((m,i)=>now.m[i]===peak?[new Date(2026,i,1).toLocaleString('en',{month:'long'})]:[])
  const labels=new Intl.ListFormat('en').format(busiest)
  return `<div class="section"><h2>Who came back?</h2>
  <p>${common} organisations paid for rooms in both years. ${labels} had the most paying organisations in 2026, with ${peak}${busiest.length>1?' each':''}.</p>
  <h4>Paying organisations by rental bill month</h4>${bars(old.m,now.m)}</div>`
}
function compare(i){
  const money=location.hash.split('/')[0]==='#economy'
  if(money) monthFocus=i
  const get=y=>money?cash(y.funds.month[i])[metric]:y.m[i]
  let a=get(old), b=get(now),fmt=money?v=>amount(metric,v):num
  document.querySelectorAll('.chart button').forEach((el,j)=>{
    el.classList.toggle('selected',i===j)
    el.setAttribute('aria-pressed',String(i===j))
  })
  el('detail').innerHTML=`<b>${months[i]||'1–13 Dec'} · ${money?metrics[metric]:'Paying organisations'}</b><div class="compare"><span>2025　${fmt(a)}</span><span>2026　${fmt(b)}</span><span class="delta">${signedChange(b-a,fmt)} · ${pct(b,a)}</span></div>`
}
function space(){
  main.innerHTML=`<div class="section"><div class="label">January – November 2026</div><h1>Room to <em>gather</em></h1>
   <p>Each minute counts once per room. We split overnight reservations at midnight in Brussels and leave out shifts. Merging overlaps removed <b>${duration(now.removed)}</b> from the total.</p></div>
   <div class="rooms"><div id="roomBars"></div><div class="panel" id="roomInfo"></div></div>
   <div class="row"><h3>Day by day</h3><input aria-label="Choose a day" type="date" min="2026-01-01" max="2026-11-30" id="pick" onchange="if(this.value&&this.validity.valid)selectDay(this.value.slice(5))"></div>
   <p class="hint">Darker orange means more time booked. Select a square or choose a date to see the schedule.</p>
   <div id="heat" class="heat"></div><div id="day" class="note" aria-live="polite"></div>
   <div class="section"><h3>Who paid for these rooms?</h3><p id="payingRooms"></p><div id="examples" class="row"></div></div>
   <p class="hint">2025 has only ${old.sourceCount} detailed entries for these months. For a fairer year-on-year comparison, the <a href="#yearbook">yearbook</a> compares organisations that paid for rooms.</p>`
  const [,r,d]=location.hash.split('/')
  room(allRooms.includes(r)?r:'all',d)
}
let selectedRoom,peak
function room(k,chosen){
  selectedRoom=k
  const days=totals[k],h=total(k),name=rooms[k]||'All rooms'
  peak=keys(days).sort((a,b)=>days[b]-days[a]||a.localeCompare(b))[0]
  const ties=keys(days).filter(d=>days[d]===days[peak]).length
  el('roomBars').innerHTML=['all',...allRooms].map(x=>`<button aria-pressed="${k===x}" class="${k===x?'on':''}" onclick="room('${x}')"><span class="row"><b>${rooms[x]||'All rooms'}</b>${duration(total(x))}</span><i style="width:${100*total(x)/now.seconds}%"></i></button>`).join('')
  el('roomInfo').innerHTML=`<small>${name} · ${keys(days).length} days booked</small><strong>${duration(h)}</strong>
   <p>${k==='all'?'Across six rooms. A meeting in each of two rooms for one hour adds up to two room-hours.':(h/now.seconds*100).toFixed(1)+'% of all room-hours. Full-day reservations include the night.'}</p>
   <hr><small>${ties>1?ties+' days tied for busiest':'Busiest day'}</small><h3>${dayName(peak)} · ${duration(days[peak])}</h3>
   <button onclick="selectDay(peak);el('day').scrollIntoView({block:'center'})">See ${ties>1?'first ':''}schedule ↓</button>`
  el('heat').innerHTML=months.map((m,i)=>'<small>'+m+'</small>'+Array.from({length:31},(_,j)=>{
    const d=two(i+1)+'-'+two(j+1),t=days[d]||0
    if(new Date(2026,i,j+1).getMonth()!==i)return '<span></span>'
    const label=dayName(d)+' · '+name+' · '+duration(t)
    return `<button id="s${d}" style="background:${t?'rgba(255,76,2,'+(.18+.82*t/days[peak])+')':'#e9dfd7'}" aria-label="${label}" title="${label}" onclick="selectDay('${d}')"></button>`
  }).join('')).join('')
  selectDay(chosen&&el('s'+chosen)?chosen:peak)
  const payers=y=>keys(y.o).filter(id=>k==='all'||Object.values(y.o[id][1]).flat().includes(k)).sort((a,b)=>count(y.o[b])-count(y.o[a])||y.o[a][0].localeCompare(y.o[b][0]))
  const ids=payers(now)
  el('payingRooms').textContent=ids.length+' organisations paid for '+(k==='all'?'room rentals':name)+' in 2026, compared with '+payers(old).length+' in 2025. We only count room rentals we can link to a payment.'
  el('examples').innerHTML=ids.slice(0,3).map(id=>`<button onclick="card('${id}',1)">${escapeText(now.o[id][0])}</button>`).join('')+'<a href="#communities">Full directory →</a>'
}
function union(spans){
  const merged=[]
  for(const [a,b] of spans.sort((x,y)=>x[0]-y[0])){
    let last=merged.at(-1)
    if(last&&a<=last[1])last[1]=Math.max(last[1],b)
    else merged.push([a,b])
  }
  return merged
}
function selectDay(d){
  const k=selectedRoom, rs=roomKeys(k),len=now.dayLengths[d]||86400
  const periods=r=>now.spaces[r][d]||[]
  const occupied=seconds(union(rs.flatMap(periods))),n=rs.filter(r=>periods(r).length).length
  const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Brussels',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  const utc=Date.parse('2026-'+d+'T00:00:00Z'), midnight=utc-Number(formatter.format(utc).slice(0,2))*3600000
  const clock=t=>t===len?'24:00':formatter.format(midnight+t*1000)
  el('pick').value='2026-'+d
  document.querySelector('.heat .picked')?.classList.remove('picked')
  el('s'+d).classList.add('picked')
  const item=events.find(([date,r])=>date===d&&rs.includes(r))
  const totalTime=totals[k][d]||0
  el('day').innerHTML=`<div class="row"><h3>${dayName(d)} · ${rooms[k]||'All rooms'}</h3><b>${duration(totalTime)} booked</b></div>
   <p>${!n?'No recorded reservations.':k==='all'?n+' room'+(n>1?'s':'')+' booked. At least one room was reserved for a total of '+duration(occupied)+'.':k==='coworking'&&d>='06-08'&&d<='06-12'?'A five-day reservation runs from 8 to 12 June. Each day contributes 24 hours, including the night.':k==='ostrom'&&d==='06-19'?'The two-day reservation already covers this whole day. A second booking inside it adds no extra hours.':'Overlapping reservations share one time slot.'}</p>
   ${item?`<p><b>On the calendar</b>　${item[2]} · ${rooms[item[1]]}</p>`:''}
   <div class="times"><span></span><div class="row">${[0,1,2,3,4].map(t=>'<span>'+clock(t*len/4).slice(0,len===86400?2:5)+'</span>').join('')}</div><span></span></div>
   ${rs.map(r=>{
    const spans=periods(r)
    const text=spans.map(([s,e])=>clock(s)+'–'+clock(e)).join(' · ')
    return `<div class="track" aria-label="${rooms[r]} ${text}"><b>${rooms[r]}</b><div>${spans.map(([s,e])=>`<i title="${clock(s)}–${clock(e)}" style="left:${100*s/len}%;width:${100*(e-s)/len}%"></i>`).join('')}</div><span>${spans.length?duration(seconds(spans)):'—'}</span></div>`
   }).join('')}
   ${k!=='all'&&n?'<p>'+periods(k).map(([s,e])=>clock(s)+'–'+clock(e)).join(' · ')+' Brussels time</p>':''}`
}

let period='nov',metric='issued',monthFocus=10
const metrics={issued:'CHT issued',burned:'CHT burned',received:'Euros in',paid:'Euros out'}
const sign=`<svg aria-hidden="true" viewBox="0 0 200 200" class="symbol"><circle cx="100" cy="100" r="98" fill="#001309"/><path d="M100 2a98 98 0 0 0 0 196 49 49 0 0 0 0-98 49 49 0 0 1 0-98" fill="#ff4c02"/><circle cx="100" cy="51" r="14" fill="#ff4c02"/><circle cx="100" cy="149" r="14" fill="#001309"/></svg>`
let withoutHack=false
const expanded=new Set()
function cash(item){
  return withoutHack?{...item,paid:item.adjustedPaid}:item
}
function changeLoss(exclude){
  withoutHack=exclude
  metric='paid'
  monthFocus=4
  history.replaceState(null,'',exclude?'#economy/without-hack':'#economy')
  economy()
  el('lossSwitch').focus({preventScroll:true})
}
function jumpTo(group){
  let target=el(group)
  target.scrollIntoView({block:'start'})
  target.focus({preventScroll:true})
}
function signedChange(n,fmt){
  return (n<0?'−':n>0?'+':'')+fmt(Math.abs(n))
}
function changeLabel(newer,older,fmt){
  // The comparison always runs from 2025 to 2026.
  if(newer==null||older==null)
    return `<span class="change only">${newer==null?'2025':'2026'} only</span>`
  const delta=Math.round((newer-older)*1e6)/1e6
  if(!delta)return '<span class="change only">No change</span>'
  const percent=older>0?signedChange(100*delta/older,n=>n<0.05?'&lt;0.1%':n.toLocaleString('en-GB',{maximumFractionDigits:1})+'%'):''
  return `<span class="change ${delta>0?'gain':'drop'}"><b>${signedChange(delta,fmt)}</b>${percent?' <span>'+percent+'</span>':''}</span>`
}
// A single volume definition for sizing and both years of the comparison.
const volume=r=>r==null?null:Math.round((r.direct+(r.peer||0))*1e6)/1e6
const portraits=['contributors','spenders']
const recipients={
  commonshub:{name:'Commons Hub Brussels',label:'Commons Hub',logo:'/2026/report/commonshub-icon.svg'},
  opencollective:{name:'Open Collective',label:'Open Collective',logo:'/2026/report/opencollective.png'}
}
function transferPanel(interval){
  return `<article class="transfer-panel" id="transfers" tabindex="-1" aria-labelledby="transfers-heading">
    <div><h3 id="transfers-heading">Transfers to organisations</h3>
      <p>Hover or tap a logo to compare CHT received in 2026 and 2025 (${interval}).</p>
    </div>
    ${Object.entries(recipients).map(([key,org])=>`<button type="button" class="person recipient"
        data-side="transfers" data-wallet="${key}" aria-label="${org.name}, CHT received"
        aria-expanded="false" aria-controls="portrait-info">
        <span class="portrait"><img src="${org.logo}" alt="" width="90" height="90"></span>
        <span class="caption">${org.label}</span>
      </button>`).join('')}
  </article>`
}
function transferInfo(key){
  const [before,r]=data.map(y=>y.organisationTransfers[period][key])
  const fmt=n=>amount('issued',n)
  const detail=row=>row.transfers?`${row.transfers} transfer${row.transfers===1?'':'s'} from ${row.senders} wallet${row.senders===1?'':'s'}`:'No transfers'
  return `<div class="portrait-heading">${recipients[key].name}</div>
    <div class="portrait-total"><strong>${fmt(r.received)}</strong> in 2026</div>
    <div>${detail(r)}</div>
    <div class="portrait-change transfer-change">
      <b>${fmt(before.received)} in 2025</b>
      <span>${detail(before)}</span>
      ${changeLabel(r.received,before.received,fmt)}
    </div>`
}
function walletMark(key){
  // Geometric avatars are reserved for unlinked wallets. No invented faces.
  const variant=parseInt(key.slice(-4),16)
  const colors=[['#ff4c02','#ffe6c9'],['#00685d','#def599'],['#c8bafa','#2c175c']][variant%3]
  const leaves=[8,6,10][variant%3]
  return `<svg aria-hidden="true" viewBox="0 0 100 100" class="identicon">
    <rect width="100" height="100" fill="${colors[0]}"/>
    ${Array.from({length:leaves},(_,i)=>`<ellipse cx="50" cy="31" rx="${variant%3===1?10:7}" ry="18" transform="rotate(${360*i/leaves} 50 50)" fill="${colors[1]}"/>`).join('')}
    <circle cx="50" cy="50" r="11" fill="${colors[0]}"/></svg>`
}
function renderPortraits(){
  const target=el('tokens')
  const rows=side=>now.rankings[period+side].rows
  const max=Math.max(...portraits.flatMap(side=>rows(side).map(volume)))
  const interval=period==='dec'?'1 Jan – 13 Dec':'1 Jan – 30 Nov'
  const panel=side=>{
    const incoming=side==='contributors'
    const title=incoming?'Top 20 contributors':'Top 20 spenders'
    const records=rows(side)
    const photo=(r,i)=>{
      const name=r.display||'Unidentified wallet '+r.name
      const label=r.display?name.split(' ')[0]:'…'+r.name.slice(-4)
      const size=(12+16*Math.sqrt(volume(r)/max)).toFixed(3)
      const image=r.avatar?`<img src="/2026/report/portraits/${r.avatar}.jpg" alt="" width="128" height="128">`:walletMark(r.name)
      return `<button type="button" class="person${label.length>=11?' wide-caption':''}" style="--diameter:${size}cqw" data-position="${i}" data-side="${side}" data-wallet="${r.name}" aria-label="${escapeText(name).replaceAll('"','&quot;')}, CHT ${incoming?'earned':'spent'}" aria-expanded="false" aria-controls="portrait-info">
        <span class="portrait">${image}</span><span class="caption">${escapeText(label).replace(/(\.btc)$/,'<span class="suffix">$1</span>')}</span>
      </button>`
    }
    const bands=[[0,3],[3,7],[7,11],[11,15],[15,20]]
    return `<article id="${side}" class="gallery">
      <header class="gallery-head"><div><h3>${title}</h3>
        <p>${incoming?'Members who received the most tokens for their contributions to the community.':'Members who spent the most tokens on Hub services or sent them to others.'}</p></div>
        <svg viewBox="0 0 48 48" aria-hidden="true" class="direction"><circle cx="24" cy="24" r="24" fill="currentColor"/><path d="M15 33L33 15M15 15H33V33" fill="none" stroke="white" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </header>
      <div class="portraits">${bands.map(([start,end])=>`<div class="portrait-band" style="--count:${end-start}">${records.slice(start,end).map((r,i)=>photo(r,start+i)).join('')}</div>`).join('')}</div>
    </article>`
  }
  target.innerHTML=`<div class="label">Yin · CHT / ${interval} 2026</div>
    <h2>Who earned and spent CHT?</h2>
    <p class="rank-note">Larger portraits mean more CHT. Spending includes transfers out. Hover or tap to compare with 2025.</p>
    <div class="boards">${portraits.map(panel).join('')}</div>
    ${transferPanel(interval)}
    <div id="portrait-info" class="portrait-info" role="tooltip" hidden></div>`
  bindPortraits(target)
}
function portraitInfo(btn){
  const {side,position,wallet}=btn.dataset
  if(side==='transfers')return transferInfo(wallet)
  const incoming=side==='contributors'
  const [before,r]=data.map(y=>y.rankings[period+side].rows[position])
  const total=volume(r),prior=volume(before)
  const fmt=n=>amount('issued',n)
  const n=r.n+(r.transfers||0)
  const name=r.display||'Unidentified wallet · '+r.name
  return `<div class="portrait-heading">${escapeText(name)}</div>
    <div class="portrait-total"><strong>${fmt(total)}</strong> ${incoming?'earned':'spent'}</div>
    ${incoming?'':`<div class="portrait-parts">
      <span>Redeemed</span><b>${fmt(r.direct)}</b>
      <span>Transfers out</span><b>${fmt(r.peer)}</b>
    </div>`}
    <div class="portrait-change">${prior==null?'No matching record in 2025':`${fmt(prior)} in 2025 ${changeLabel(total,prior,fmt)}`}</div>
    <div class="portrait-activity">${n} ${incoming?'award':'transaction'}${n===1?'':'s'} · ${r.months} active month${r.months===1?'':'s'}</div>`
}
let closePortrait=()=>{}
function bindPortraits(root){
  const info=el('portrait-info')
  const buttons=[...root.querySelectorAll('.person')]
  let active=null, pinned=null
  function hide(){
    if(!active)return
    active.setAttribute('aria-expanded','false')
    active.removeAttribute('aria-describedby')
    buttons.forEach(btn=>btn.classList.remove('related'))
    info.hidden=true
    info.replaceChildren()
    active=null
    pinned=null
  }
  closePortrait=hide
  function show(btn){
    if(btn===active)return
    hide()
    active=btn
    buttons.forEach(b=>b.classList.toggle('related',b!==btn&&b.dataset.wallet===btn.dataset.wallet))
    info.innerHTML=portraitInfo(btn)
    info.hidden=false
    btn.setAttribute('aria-expanded','true')
    btn.setAttribute('aria-describedby',info.id)
    const rect=btn.querySelector('.portrait').getBoundingClientRect()
    const {width:w,height:h}=info.getBoundingClientRect()
    const x=Math.min(document.documentElement.clientWidth-w-12,Math.max(12,rect.left+(rect.width-w)/2))
    const y=rect.top>=h+24?rect.top-h-12:Math.min(innerHeight-h-12,rect.bottom+30)
    info.style.left=x+'px'
    info.style.top=Math.max(10,y)+'px'
  }
  for(const btn of buttons){
    btn.onpointerenter=e=>{if(e.pointerType==='mouse')show(btn)}
    btn.onpointerleave=e=>{if(e.pointerType==='mouse'&&active===btn&&pinned!==btn)hide()}
    btn.onfocus=()=>{
      if(btn.matches(':focus-visible'))requestAnimationFrame(()=>{
        if(btn===document.activeElement&&btn.matches(':focus-visible'))show(btn)
      })
    }
    btn.onblur=()=>{if(active===btn)hide()}
    btn.onclick=e=>{
      if(e.pointerType==='mouse'&&e.detail!==0&&active===btn)return
      if(pinned===btn){hide();return}
      show(btn)
      pinned=btn
    }
  }
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closePortrait()})
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.person'))closePortrait()})
window.addEventListener('resize',()=>closePortrait(),{passive:true})
window.addEventListener('scroll',()=>closePortrait(),{passive:true})


const euroSides=['customers','vendors']
const cashAmount=n=>amount('paid',n)
let topic=''
function drawEuros(){
  const topics=[...new Set(euroSides.flatMap(s=>now.rankings[s].rows.flatMap(r=>r.topics)))].sort()
  const previous=[...new Set(euroSides.flatMap(s=>old.rankings[s].rows.flatMap(r=>r?.topics||[])))].sort()
  el('euros').innerHTML=`<div class="label">Yang · Euros　/　1 Jan – 30 Nov</div>
    <h2>Who paid whom?</h2>
    <p class="rank-note">See what customers paid the Hub and what the Hub paid vendors. Both years show payments after refunds, grouped by bill month.</p>
    <div class="topic-line">
      <label for="topic-filter">Explore the top 20 by topic</label>
      <span class="select-topic"><select id="topic-filter" onchange="chooseTopic(this.value)">
        <option value="">All topics</option>
        ${topics.map(t=>`<option value="${t}" ${t===topic?'selected':''}>#${t}</option>`).join('')}
        ${previous.map(t=>`<option value="2025-${t}" ${'2025-'+t===topic?'selected':''}>#${t} (2025)</option>`).join('')}
      </select></span>
    </div>
    <p id="topic-hint" hidden>Amounts cover all payments to or from each partner across all topics.</p>
    <div class="boards" aria-live="polite">${euroSides.map(side=>`<article id="${side}" class="board">${euroBoard(side)}</article>`).join('')}</div>`
  el('topic-hint').hidden=!topic
}
function buildingCosts(){
  const assessment=[['property','Property'],['office','Office'],['surfaces','Non-residential surfaces']]
  const headline=(key)=>`<div class="cost-amount">
    <strong>${cashAmount(now.costs[key])}</strong>${changeLabel(now.costs[key],old.costs[key],cashAmount)}
    <span>${cashAmount(old.costs[key])} in 2025</span></div>`
  const detail=(label,read)=>`<tr><th scope="row">${label}</th>${[now,old].map(y=>{
    const value=read(y.costs)
    return `<td>${value==null?'<span aria-label="No separate assessment">—</span>':cashAmount(value)}</td>`
  }).join('')}</tr>`
  const until=period==='nov'?'30 Nov':'13 Dec'
  return `<section id="costs" class="section rankings" tabindex="-1">
    <div class="label">The cost of sharing the space</div>
    <h2>Rent and taxes</h2>
    <div class="boards building-costs">
      <article class="cost-card">
        <h3>Building taxes</h3>
        <span class="cost-period">The Hub’s share for all of 2026</span>
        ${headline('taxes')}
        <table aria-label="Annual building tax assessments">
          <thead><tr><th scope="col">Tax</th><th scope="col">2026</th><th scope="col">2025</th></tr></thead>
          <tbody>${assessment.map(([key,label])=>detail(label,c=>c.levies[key])).join('')}</tbody>
        </table>
        <p>We count each tax in the year it covers. The Hub paid the 2025 office tax in September 2026. The 2026 total includes amounts still due.</p>
        <a href="https://commonshub.brussels/taxes">See how the Hub’s share is calculated ↗</a>
      </article>
      <article class="cost-card">
        <h3>Monthly rent</h3>
        <span class="cost-period">Rent for December 2026</span>
        ${headline('rent')}
        <table aria-label="Rent payments after refunds">
          <thead><tr><th scope="col">Rent paid</th><th scope="col">2026</th><th scope="col">2025</th></tr></thead>
          <tbody>${detail('1 Jan – '+until,c=>c.rentPaid[period])}</tbody>
        </table>
        <div class="change-row">${changeLabel(now.costs.rentPaid[period],old.costs.rentPaid[period],cashAmount)} vs 2025</div>
        <p>The Hub rents 439 m² across two floors. The payment totals above use the date money changed hands and include refunds. A payment can cover an earlier month.</p>
        <a href="https://commonshub.brussels/expenses/rent">See the Hub’s monthly rent ↗</a>
      </article>
    </div>
  </section>`
}
function chooseTopic(value){
  topic=value
  el('topic-hint').hidden=!topic
  for(const side of euroSides)el(side).innerHTML=euroBoard(side)
}
function toggleBoard(side){
  if(expanded.has(side))expanded.delete(side)
  else expanded.add(side)
  const before=el(side+'-more').getBoundingClientRect().top
  el(side).innerHTML=euroBoard(side)
  const next=el(side+'-more')
  if(!expanded.has(side))scrollBy(0,next.getBoundingClientRect().top-before)
  next.focus({preventScroll:true})
}
function topicLabels(tags){
  return tags.map(t=>`<span class="hashtag" data-topic="${t}">#${t}</span>`).join('')
}
function euroBoard(side){
  const source=now.rankings[side]
  const title=side==='customers'?'Top customers':'Top vendors'
  const limit=topic||expanded.has(side)?20:5
  const previous=topic.startsWith('2025-')
  const tag=previous?topic.slice(5):topic
  const label='#'+tag+(previous?' (2025)':'')
  const rows=source.rows.map((r,i)=>{
    const entries=[old.rankings[side].rows[i],r]
    return {r,entries,pair:entries.map(x=>x?.paid??null),pos:source.rows.findIndex(t=>t.paid===r.paid)+1}
  }).filter(({entries})=>!topic||entries[previous?0:1]?.topics?.includes(tag)).slice(0,limit)
  if(!rows.length)return `<h3>${title}</h3><p class="empty-topic">No ${side} in the top 20 match ${label}.</p>`
  const sum=rows.reduce((s,e)=>s+e.r.paid,0)
  const summary=topic?`${rows.length} of the top 20 · ${label}`:`${source.stats[0].count} ${side} · Top ${rows.length} total ${cashAmount(sum)} in 2026`
  const max=Math.max(1,...rows.flatMap(row=>row.pair).map(n=>Math.abs(n||0)))
  function line(n,i){
    return `<span class="year-line year-${i}"><span>${2025+i}</span>
      <span class="measure" aria-hidden="true">${n>0?`<i style="width:${100*n/max}%"></i>`:''}</span>
      <span class="figure">${n==null?'<span class="missing">No record</span>':cashAmount(n)}</span></span>`
  }
  const action=expanded.has(side)?'Show top 5':'Show top 20'
  return `<h3>${title}</h3><div class="board-sub">${summary}</div>
    ${rows.map(({r,entries,pair,pos})=>`<details class="rank-row">
      <summary>
        <span class="rank-id"><span class="rank-n">${pos}</span><span class="rank-name">${escapeText(r.name)}</span><i aria-hidden="true" class="expand-sign"></i></span>
        <span class="topics">${topicLabels(r.topics)}</span>
        ${line(pair[1],1)}${line(pair[0],0)}
        ${entries[0]?.topics?`<span class="past-topics"><span>2025</span>${topicLabels(entries[0].topics)}</span>`:''}
        <span class="change-row">${changeLabel(pair[1],pair[0],cashAmount)}<span>${pair.includes(null)?'':'vs 2025'}</span></span>
      </summary>
      ${euroDetail(side,entries)}
    </details>`).join('')}
    ${topic?'':`<button id="${side}-more" aria-label="${action} · ${title}" class="more" onclick="toggleBoard('${side}')">${action}</button>`}`
}
function euroDetail(side,entries){
  const pairs=[[side==='customers'?'Received':'Paid',t=>cashAmount(t.paid)],...months.map((m,i)=>[m,t=>t.series[i]?cashAmount(t.series[i]):'—']).filter((_,i)=>entries.some(t=>t?.series[i]))]
  const footer=[1,0].filter(i=>entries[i]?.categories.length).map(i=>`<div>${i+2025} · ${entries[i].categories.map(escapeText).join(' · ')}</div>`).join('')
  return `<div class="breakdown">
    <b>Payments by bill month</b>
    <table><thead><tr><th>Breakdown</th><th>2026</th><th>2025</th></tr></thead><tbody>${pairs.map(([label,get])=>`<tr><th scope="row">${label}</th>${[1,0].map(i=>'<td>'+(entries[i]?get(entries[i]):'—')+'</td>').join('')}</tr>`).join('')}</tbody></table>
    ${footer}</div>`
}


function economy(){
  closePortrait()
  const cur=cash(now.funds[period]),prev=cash(old.funds[period])
  const lossSwitch=`<label class="loss-toggle">
    <input role="switch" id="lossSwitch" type="checkbox" aria-labelledby="lossLabel" aria-describedby="effect" ${withoutHack?'checked':''} onchange="changeLoss(this.checked)">
    <span class="track-switch" aria-hidden="true"></span>
    <span><span id="lossLabel">Without the May 2026 hack</span>
      <span aria-live="polite" id="effect">${withoutHack?'Excludes':'Includes'} the ${amount('paid',cur.exceptional)} loss</span></span>
  </label>`
  const line=(k,control='')=>`<div class="flow"><b>${metrics[k]}</b><strong>${amount(k,cur[k])}</strong>
    <div><span class="delta">${signedChange(cur[k]-prev[k],n=>amount(k,n))} · ${pct(cur[k],prev[k])}</span> <span class="baseline">${amount(k,prev[k])} in 2025</span></div>${control}</div>`
  const net=(income,out,title)=>{
    const text=y=>(y[income]>y[out]?'+':'')+amount(income,y[income]-y[out])
    return `<div class="net"><b>${title}</b><div>${text(cur)} in 2026</div><div>${text(prev)} in 2025</div></div>`
  }
  main.innerHTML=`<div class="section opening"><div><div class="label">The Commons Hub economy</div><h1>Yin <em>&amp;</em> yang</h1>
   <p>Someone takes a shift welcoming people. A group pays to hold a workshop. Both help keep the same doors open.</p>
   <div class="jump"><button onclick="jumpTo('tokens')">CHT portraits</button><button onclick="jumpTo('euros')">Euro rankings</button><button onclick="jumpTo('costs')">Rent and taxes</button><button onclick="jumpTo('monthly')">By month</button></div></div>${sign}</div>
   <div class="row switch"><b>Compare the same dates in 2026 and 2025</b>
    <div class="row">${['nov','dec'].map((val,i)=>`<button aria-pressed="${val===period}" class="${val===period?'on':''}" onclick="period='${val}';monthFocus=${i+10};economy()">${i?'1 Jan – 13 Dec':'1 Jan – 30 Nov'}</button>`).join('')}</div>
   </div>
   <div class="funds">
    <article><small>Yin　/　Contributions</small><h3>Commons Hub Tokens</h3>
     <p>Members earn CHT by taking care of the Hub. They can spend tokens on a spare desk or a room when it’s free. A shift earns tokens without adding to booked room-hours.</p>
     ${line('issued')}${line('burned')}${net('issued','burned','Change in token supply')}</article>
    <article><small>Yang　/　Money</small><h3>Euros</h3>
     <p>Rentals, memberships and other payments bring in euros. They help cover rent, utilities and other bills.</p>
     ${line('received')}${line('paid',lossSwitch)}${net('received','paid',withoutHack?'Net cash flow without the hack':'Net cash flow')}</article>
   </div>
   <section tabindex="-1" id="tokens" class="section rankings"></section>
   <section tabindex="-1" id="euros" class="section rankings"></section>
   ${buildingCosts()}
   <section tabindex="-1" id="monthly" class="section"><h2>Month by month</h2><p>Choose a flow, then pick a month to compare both years.${period==='dec'?' December covers the first 13 days in each year.':''} ${withoutHack?'Euro outflows exclude the May 2026 loss.':'Euro outflows include the May 2026 loss.'}</p>
   <div class="row" id="moneyButtons"></div><div id="moneyChart"></div></section>
   <div class="jump"><a href="https://commonshub.brussels/economy">How the economy works</a><button onclick="scrollTo(0,0)">Back to totals</button></div>`
  renderPortraits()
  drawEuros()
  changeMetric(metric)
}

function changeMetric(k){
  metric=k
  el('moneyButtons').innerHTML=keys(metrics).map(name=>`<button aria-pressed="${name===metric}" class="${name===metric?'on':''}" onclick="changeMetric('${name}')">${metrics[name]}</button>`).join('')
  const series=y=>y.funds.month.slice(0,period==='nov'?11:12).map(row=>cash(row)[metric])
  el('moneyChart').innerHTML=bars(series(old),series(now),n=>amount(metric,n))
  compare(monthFocus)
}
async function card(id,y=mode){
  current=id
  const [name,charges]=data[y].o[id],specific=[...new Set(Object.values(charges).flat())].map(r=>rooms[r]||'Unspecified').join(', ')
  inside.innerHTML='<div class="export" aria-live="polite">Preparing year card…</div>'
  modal.showModal()
  const c=document.createElement('canvas')
  c.width=1080;c.height=1350
  const g=c.getContext('2d'),icon=el('hubmark'),ink='#001309'
  try{
    await Promise.all([document.fonts.load('bold 72px DM'),document.fonts.load('42px DM'),icon.decode()])
    if(id!==current||!modal.open)return
    g.fillStyle='#efe2d8'
    g.fillRect(0,0,1080,1350)
    g.drawImage(icon,68,64,92,92)
    function label(str,x,y,size,bold=false,width=944){
      g.fillStyle=ink
      g.font=(bold?'bold ':'')+size+'px DM, sans-serif'
      g.fillText(str,x,y,width)
    }
    label('Commons Hub Brussels',188,124,48,true)
    label(String(2025+y),880,124,46,true)
    function wrap(size){
      g.font='bold '+size+'px DM, sans-serif'
      let lines=[],line=''
      for(const word of name.split(' ')){
        if(line&&g.measureText(line+' '+word).width>944){lines.push(line);line=''}
        line=(line+' '+word).trim()
      }
      return lines.concat(line)
    }
    let size=92,lines=wrap(size)
    while(lines.length*size*1.08>375&&size>40){size-=2;lines=wrap(size)}
    lines.forEach((s,i)=>label(s,68,252+size*i*1.06,size,true))
    label('Paid room rentals in '+(2025+y),68,608,34,true)
    label(specific,68,663,40)
    ;[1,0].forEach((yr,j)=>{
      const o=data[yr].o[id],top=775+j*201
      label(String(2025+yr),68,top,48,true)
      label(count(o)+' rental month'+(count(o)===1?'':'s'),250,top,39)
      months.forEach((m,i)=>{
        const x=106+i*86.5
        g.fillStyle=o?.[1][two(i+1)]?'#ff4c02':'#fff9f3'
        g.beginPath();g.arc(x,top+63,29,0,2*Math.PI);g.fill()
        g.textAlign='center';label(m,x,top+132,26);g.textAlign='left'
      })
    })
    g.fillStyle=ink;g.fillRect(68,1164,944,2)
    label('A year in common   /   January – November',68,1231,42,true)
    label('commonshub.brussels/2026',68,1290,34)
    const src=c.toDataURL('image/png'),filename='Commons-Hub-'+(2025+y)+'-'+name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-')+'.png'
    inside.innerHTML=`<div class="export"><img id="yearcard" alt=""><div class="row"><a class="save on" download="${filename}" href="${src}">Save PNG ↓</a><span>1080 × 1350</span></div></div>`
    el('yearcard').alt=name+' · '+specific+'. '+[1,0].map(n=>(2025+n)+' rental months '+(keys(data[n].o[id]?.[1]||{}).sort().map(m=>months[+m-1]).join(', ')||'none')).join('. ')
    el('yearcard').src=src
  }catch(error){
    inside.textContent=name+' · '+specific+'. Could not generate this card. Please reopen to try again.'
    console.error(error)
  }
}
function render(){
  closePortrait()
  const pages={'#yearbook':year,'#rooms':space,'#communities':community,'#economy':economy}
  const hash=location.hash.split('/')[0]
  document.querySelectorAll('nav a').forEach(a=>{
    const active=a.hash===(pages[hash]?hash:'#yearbook')
    a.classList.toggle('on',active)
    if(active)a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  })
  modal.close()
  const page=pages[hash]||year
  const anchor=location.hash.split('/')[1]
  if(page===economy){
    withoutHack=anchor==='without-hack'
    if(withoutHack){metric='paid';monthFocus=4}
  }
  page()
  if(page===year&&['praise','hosts','vision'].includes(anchor))jumpTo(anchor)
  else if(page===economy&&['tokens','transfers','euros','costs','monthly'].includes(anchor))jumpTo(anchor)
  else if(hash==='#rooms'&&location.hash.includes('/'))el('day').scrollIntoView({block:'center'})
  else scrollTo(0,0)
}
onhashchange=render
render()
