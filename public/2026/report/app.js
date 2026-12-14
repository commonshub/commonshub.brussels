const main=document.querySelector('main'),months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov'.split(' '),rooms={ostrom:'Ostrom',coworking:'Coworking',satoshi:'Satoshi',angel:'Angel',mushroom:'Mush Room',phonebooth:'Phonebooth'},[old,now]=data,photos=[8,5,0,1,3,4,2,10,12,16],caps=['October · A full house','December · Plant care','December · Gathering together','December · Cleaning up','December · After dark','December · In the kitchen','December · Outside the Hub','October · A conversation','October · Open coworking','June · Potted plants'],escapeText=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;'),keys=Object.keys,count=o=>o?keys(o[1]).length:0
let pic=0,mode=1,filter='All',query='',current
const badge='<svg class=badge viewBox="0 0 200 200"><polygon fill="#d6ed83" points="'+Array.from({length:40},(_,i)=>{let r=i%2?87:100;return [100+r*Math.sin(i*Math.PI/20),100+r*Math.cos(i*Math.PI/20)].join(',')}).join(' ')+'"/><text x="100" y="118" text-anchor="middle" font-size="54" font-weight="bold" letter-spacing="-3">2026</text></svg>'
function album(){return '<button class="photo big" onclick="showPhoto(pic)"><img src="/2026/report/'+photos[pic]+'.webp" alt="'+caps[pic]+'"></button><button class="photo little" onclick="showPhoto((pic+1)%10)"><img src="/2026/report/'+photos[(pic+1)%10]+'.webp" alt="'+caps[(pic+1)%10]+'"></button>'+badge+'<div class=controls><button onclick="turn(-1)" aria-label="Previous photo">‹</button><button onclick="turn(1)">Next photo</button></div>'}
function turn(n){pic=(pic+n+10)%10;document.querySelector('.album').innerHTML=album()}
function showPhoto(i){inside.innerHTML='<img src="/2026/report/'+photos[i]+'.webp" alt="'+caps[i]+'"><div class=row>'+caps[i]+'<button onclick="showPhoto('+(i+1)%10+')">Next photo</button></div>';modal.showModal()}
const intro='<div class=label>Jan – Nov 2026　 /　 vs 2025</div>'
function year(){main.innerHTML='<div class=hero><div>'+intro+'<h1>A year<br>in <em>common</em></h1><p>At 51 Rue de la Madeleine, a room full of people and the person who cares for the plants are both part of the story.</p></div><div class=album>'+album()+'</div></div>'+stats()+story()+graph()+'<div class=section><h2>Between gatherings</h2><p>A few moments from the community archive, including December. Tap a photo to see it in full.</p><div class=grid>'+photos.map((p,i)=>'<button onclick="showPhoto('+i+')"><img loading=lazy src="/2026/report/'+p+'.webp" alt="'+caps[i]+'">'+caps[i]+'</button>').join('')+'</div><div class=row><a href="https://commonshub.brussels/2026/photos">Full photo archive</a><button onclick="location.hash=\'rooms\'">Explore the rooms</button></div></div>';compare(now.m.indexOf(Math.max(...now.m)))}
function community(){main.innerHTML='<div class=section>'+intro+'<h1 style="font-size:clamp(50px,7vw,100px)">Who shared <em>the space?</em></h1><p>'+common+' organisations paid for rooms in both years. Explore their rentals and download a year card. Hosts can differ from payers, and groups using space for free are missing here.</p></div>'+stats(true)+'<div class=section><div class=row><input type=search placeholder="Find an organisation" aria-label="Find an organisation" oninput="query=this.value;list()"><div class=row id=years></div></div><div class=row style="margin:18px 0" id=filters></div><p id=result></p><div class=people id=people></div></div>';query='';list()}
function list(){years.innerHTML=[1,0].map(y=>'<button class="'+(mode===y?'on':'')+'" onclick="mode='+y+';list()">'+(2025+y)+'</button>').join('');filters.innerHTML=['All','Multiple months','Both years','Only this year'].map(f=>'<button class="'+(filter===f?'on':'')+'" onclick="filter=this.textContent;list()">'+f+'</button>').join('');let o=data[mode].o,ids=keys(o).filter(id=>o[id][0].toLowerCase().includes(query.toLowerCase())&&({'All':true,'Multiple months':count(o[id])>1,'Both years':!!data[1-mode].o[id],'Only this year':!data[1-mode].o[id]})[filter]).sort((a,b)=>count(o[b])-count(o[a])||o[a][0].localeCompare(o[b][0]));result.textContent=ids.length+' organisations · Each orange dot marks the bill month of a room rental with a confirmed payment.';people.innerHTML=ids.map(id=>'<button onclick="card(\''+id+'\')"><b>'+escapeText(o[id][0])+'</b><div><div class=dots>'+months.map((m,i)=>'<i title="'+m+'" class="'+(o[id][1][String(i+1).padStart(2,0)]?'active':'')+'"></i>').join('')+'</div><small>'+count(o[id])+' mo · '+(data[1-mode].o[id]?'Both years':2025+mode)+'</small></div></button>').join('')||'Try a shorter name or another filter.'}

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
 ['11-30','ostrom','Brussels AGI Collective']
]
function story(){
  return `<div class="section"><h2>One address, many hosts</h2><p>From a hackathon for International Women’s Day to a shared Friday lunch, here are four public events from the room calendars. Pick one to see its day.</p>
    <div class="moments">${events.map(([d,k,t])=>`<a href="#rooms/${k}/${d}"><small>${dayName(d)} ↗</small><b>${t}</b>${rooms[k]}</a>`).join('')}</div>
    <div class="row"><a href="#communities">Meet the organisations →</a><a href="#economy">Explore yin &amp; yang →</a></div></div>`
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
  const busy=now.m.indexOf(Math.max(...now.m))
  return `<div class="section"><h2>Who came back?</h2>
  <p>${common} organisations paid for rooms in both years. ${months[busy]} had the most paying organisations in 2026, with ${now.m[busy]} compared with ${old.m[busy]} a year earlier.</p>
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
const rankState={tokens:{year:1,option:0},euros:{year:1,option:0}}
const expanded=new Set()
const titles={receivers:'Top CHT receivers',spenders:'Top CHT spenders',customers:'Top customers',vendors:'Top vendors'}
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
function boardOption(group,key,value){
  rankState[group][key]=value
  drawBoards(group)
  el(group+'-'+key+'-'+value).focus({preventScroll:true})
}
function jumpTo(group){
  let target=el(group)
  target.scrollIntoView({block:'start'})
  target.focus({preventScroll:true})
}
function toggles(group,key,names,caption){
  return `<div class="choices" role="group" aria-label="${caption}">${names.map(([label,value])=>`<button id="${group}-${key}-${value}" aria-pressed="${value===rankState[group][key]}" onclick="boardOption('${group}','${key}',${value})">${label}</button>`).join('')}</div>`
}
function drawBoards(group){
  const token=group==='tokens'
  const {option}=rankState[group]
  const interval=token&&period==='dec'?'1 Jan – 13 Dec':'1 Jan – 30 Nov'
  const title=token?'Who received and spent CHT?':'Who paid whom?'
  const note=token?
    (option?'These totals include transfers between wallets. Transfers leave the token supply unchanged.':'Members receive new CHT for contributions. The Hub burns tokens when members redeem them.') :
    'Only money received from customers and paid to vendors counts here. Both years cover January to November, grouped by the month of the bill.'
  const sides=token?['receivers','spenders']:['customers','vendors']
  el(group).innerHTML=`<div class="label">${token?'Yin · Tokens':'Yang · Euros'}　/　${interval}</div>
    <h2>${title}</h2><p class="rank-note">${note}${token?' Names come from the Hub’s public profiles and Nostr.':''}</p>
    <div class="rank-controls">
      ${token?toggles(group,'option',[['Issued & burned',0],['Include transfers',1]],'CHT ranking method'):''}
      <div class="rank-year"><span>Rank by</span>${toggles(group,'year',[['2026',1],['2025',0]],'Rank '+(token?'wallets':'businesses')+' by year')}</div>
    </div>
    <div class="boards">${sides.map(side=>`<article id="${side}" class="board">${board(side,group)}</article>`).join('')}</div>`
}
function toggleBoard(side,group){
  if(expanded.has(side))expanded.delete(side)
  else expanded.add(side)
  const focus=el(side+'-more')
  const before=focus.getBoundingClientRect().top
  el(side).innerHTML=board(side,group)
  const next=el(side+'-more')
  if(!expanded.has(side)){
    scrollBy(0,next.getBoundingClientRect().top-before)
  }
  next.focus({preventScroll:true})
}
function signedChange(n,fmt){
  return (n<0?'−':n>0?'+':'')+fmt(Math.abs(n))
}
function changeLabel(newer,older,fmt){
  // The comparison always runs from 2025 to 2026, even when ranked by 2025.
  if(newer==null||older==null)
    return `<span class="change only">${newer==null?'2025':'2026'} only</span>`
  const delta=Math.round((newer-older)*1e6)/1e6
  if(!delta)return '<span class="change only">No change</span>'
  const percent=older>0?signedChange(100*delta/older,n=>n<0.05?'&lt;0.1%':n.toLocaleString('en-GB',{maximumFractionDigits:1})+'%'):''
  return `<span class="change ${delta>0?'gain':'drop'}"><b>${signedChange(delta,fmt)}</b>${percent?' <span>'+percent+'</span>':''}</span>`
}
function board(side,group){
  const token=group==='tokens', idx=token?period+side:side
  const {year,option}=rankState[group]
  const source=data[year].rankings[idx]
  const summary=source.stats[option]
  const shown=expanded.has(side)?10:5
  const value=r=>!r?null:token?Math.round((r.direct+(option?r.peer:0))*1e6)/1e6:r.paid
  const money=n=>amount(token?'issued':'paid',n)
  const rows=source.rows.map((r,i)=>{
    const entries=data.map(y=>y.rankings[idx].rows[i])
    return {r,entries,pair:entries.map(value)}
  }).filter(e=>e.pair[year]>0)
    .sort((a,b)=>b.pair[year]-a.pair[year]||a.r.name.localeCompare(b.r.name)).slice(0,shown)
  const sum=rows.reduce((s,e)=>s+e.pair[year],0)
  const coverage=token?(100*sum/summary.sum).toFixed(1):''
  const unit=token?'wallets':side==='customers'?'customers':'vendors'
  const title=titles[side]
  const summaryText=token?`${summary.count} wallets · Top ${shown} account for ${coverage}%`:`${summary.count} ${unit} · Top ${shown} total ${money(sum)}`
  const max=Math.max(1,...rows.flatMap(row=>row.pair).map(n=>Math.abs(n||0)))
  function line(n,i){
    return `<span class="year-line year-${i}"><span>${2025+i}</span>
      <span class="measure" aria-hidden="true">${n>0?`<i style="width:${100*n/max}%"></i>`:''}</span>
      <span class="figure">${n==null?'<span class="missing">No record</span>':money(n)}</span></span>`
  }
  return `<h3>${title}</h3><div class="board-sub">${summaryText} in ${2025+year}</div>
     ${rows.map(({r,entries,pair})=>{
      const pos=1+rows.findIndex(entry=>entry.pair[year]===pair[year])
      return `<details class="rank-row">
        <summary>
          <span class="rank-id"><span class="rank-n">${pos}</span><span class="rank-name${token&&!r.display?' wallet-code':''}">${escapeText(r.display||r.name)}</span><i aria-hidden="true" class="expand-sign"></i></span>
          ${line(pair[1],1)}${line(pair[0],0)}
          <span class="change-row">${changeLabel(pair[1],pair[0],money)}<span>${pair.includes(null)?'':'vs 2025'}</span></span>
        </summary>
        ${boardDetail(side,token,r,entries,option,money)}
      </details>`
     }).join('')}
     <button id="${side}-more" aria-label="${expanded.has(side)?'Show top 5':'Show top 10'} · ${title}" class="more" onclick="toggleBoard('${side}','${group}')">${expanded.has(side)?'Show top 5':'Show top 10'}</button>`
}
function boardDetail(side,token,r,entries,option,fmt){
  const earn=side==='receivers',customer=side==='customers'
  const pairs=token?[[earn?'Newly issued':'Burned',t=>fmt(t.direct)],[earn?'Transfers in':'Transfers out',t=>fmt(t.peer)],['Transactions',t=>t.n+(option?t.transfers:0)],['Active months',t=>option?t.months:t.active]]:
    [[customer?'Received':'Paid',t=>fmt(t.paid)],...months.map((m,i)=>[m,t=>t.series[i]?fmt(t.series[i]):'—']).filter((_,i)=>entries.some(t=>t?.series[i]))]
  const source=r.source==='nostr'?'Nostr profile':'Hub contributor profile'
  const heading=token?(r.display?`${source} · ${escapeText(r.name)}`:'No verified public name for this wallet'):'Payments by bill month'
  const footer=token?(!option&&entries.some(t=>t?.peer)?'Transfers are shown here for context and excluded from this ranking.':''):
    [1,0].filter(i=>entries[i]?.categories.length).map(i=>`<div>${i+2025} · ${entries[i].categories.map(escapeText).join(' · ')}</div>`).join('')
  return `<div class="breakdown">
    <b>${heading}</b>
    <table><thead><tr><th>Breakdown</th><th>2026</th><th>2025</th></tr></thead><tbody>${pairs.map(([label,get])=>`<tr><th scope="row">${label}</th>${[1,0].map(i=>'<td>'+(entries[i]?get(entries[i]):'—')+'</td>').join('')}</tr>`).join('')}</tbody></table>
    ${footer}</div>`
}

function economy(){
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
   <div class="jump"><button onclick="jumpTo('tokens')">CHT rankings</button><button onclick="jumpTo('euros')">Euro rankings</button><button onclick="jumpTo('monthly')">By month</button></div></div>${sign}</div>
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
   <section tabindex="-1" id="monthly" class="section"><h2>Month by month</h2><p>Choose a flow, then pick a month to compare both years.${period==='dec'?' December covers the first 13 days in each year.':''} ${withoutHack?'Euro outflows exclude the May 2026 loss.':'Euro outflows include the May 2026 loss.'}</p>
   <div class="row" id="moneyButtons"></div><div id="moneyChart"></div></section>
   <div class="jump"><a href="https://commonshub.brussels/economy">How the economy works</a><button onclick="scrollTo(0,0)">Back to totals</button></div>`
  drawBoards('tokens')
  drawBoards('euros')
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
  if(page===economy&&['tokens','euros','monthly'].includes(anchor))jumpTo(anchor)
  else if(hash==='#rooms'&&location.hash.includes('/'))el('day').scrollIntoView({block:'center'})
  else scrollTo(0,0)
}
onhashchange=render
render()
