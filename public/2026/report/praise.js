// The screen's graph and the captions use the same local person index.
// Lay out the portraits in three loose rings so the buttons stay usable on phones.
const praiseBook=(()=>{
  const {people,links,notes,archive}=praiseData
  const months='January February March April May June July August September October November December'.split(' ')
  const monthOf=n=>months.indexOf(n.when.split(' ').pop())
  // Open on Dean's note. Going forward from there starts the year in January.
  const timeline=[notes[0],...archive,...notes.slice(1).sort((a,b)=>
    monthOf(a)-monthOf(b)||parseInt(a.when)-parseInt(b.when))]
  const positions=Array(people.length)
  positions[1]=[231,206]
  positions[4]=[332,238]
  function ring(ids,rx,ry,offset){
    ids.forEach((id,i)=>{
      const theta=(i+offset)*Math.PI*2/ids.length
      const adjust=[1,.94,1.03,.96,1.04,.98][i%6]
      positions[id]=[Math.round(280+rx*adjust*Math.cos(theta)),Math.round(220+ry*adjust*Math.sin(theta))]
    })
  }
  ring([17,0,3,11,7,12,10,14],142,117,-.26)
  ring([22,23,6,5,2,13,8,9,15,19,16,18,21,20],239,180,-.35)
  const key=(a,b)=>a<b?a+'-'+b:b+'-'+a
  const pairPaths=new Map()
  function link(a,b){
    const [x,y]=positions[a],[u,v]=positions[b]
    const bend=(a+b)%2?.072:-.072
    return `M ${x} ${y} Q ${(x+u)/2+(y-v)*bend} ${(y+v)/2+(u-x)*bend} ${u} ${v}`
  }
  for(const [a,b] of links)if(!pairPaths.has(key(a,b)))pairPaths.set(key(a,b),link(a,b))
  function face(id){
    const person=people[id]
    return person.photo?`<img src="/2026/report/portraits/${person.photo}.jpg" width="72" height="72" alt="">`:`<span class="p-initial">${person.name[0]}</span>`
  }
  function dot(person,id){
    const [x,y]=positions[id]
    const name=escapeText(person.name).replaceAll('"','&quot;')
    return `<button type="button" class="p-node" data-p="${id}" aria-label="Read a thank-you involving ${name}" style="left:${100*x/560}%;top:${100*y/440}%">
      <span class="p-face">${face(id)}</span><span class="p-tag ${x>444?'at-right':x<117?'at-left':''}">${name}</span>
    </button>`
  }
  function view(){
    return `<section class="praise" id="praise" tabindex="-1" aria-labelledby="praise-title">
      <div class="p-heading">
        <div class="label">A year of thank-yous · 2026</div>
        <h2 id="praise-title">Who thanked whom?</h2>
      </div>
      <div class="p-paper-wrap">
        <div class="p-paper" id="p-note" role="status" aria-live="polite" aria-atomic="true"></div>
        <div class="p-controls">
          <button type="button" id="p-back" aria-label="Previous thank-you" aria-controls="p-note">Back</button>
          <button type="button" id="p-next" aria-label="Next thank-you" aria-controls="p-note">Next<span> note</span></button>
          <select id="p-month" aria-label="Choose a month of thank-yous" aria-controls="p-note">
            ${months.map((m,i)=>`<option value="${i}">${m}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="p-picture" id="p-graph">
        <div class="p-network" role="group" aria-label="Thank-you network">
          <svg viewBox="0 0 560 440" preserveAspectRatio="none" aria-hidden="true">
            <g class="p-strands">${[...pairPaths.values()].map(d=>`<path d="${d}"/>`).join('')}</g>
            <g id="p-traces"></g>
          </svg>
          ${people.map(dot).join('')}
        </div>
        <p class="p-hint">Pick a portrait to follow a thank-you.</p>
      </div>
      <div class="p-picture" id="p-archive" hidden></div>
      <div class="p-source" id="p-channel-source">January to June in public posts · #praise network from 22 July to 11 December
        <a href="https://commonshub.brussels/contributions/screen/1">See the Hub’s live screen</a>
      </div>
      <div class="p-source" id="p-archive-source" hidden>January to June · Newsletters and public posts
        <button type="button" id="p-resume">Back to the #praise network</button>
      </div>
    </section>`
  }
  function bind(){
    let current=0
    let lastNetworkNote=0
    const buttons=[...el('praise').querySelectorAll('.p-node')]
    const picker=el('p-month')
    const album=el('p-archive')
    function showArchive(n){
      album.innerHTML=`<figure class="p-print">
        <img src="${n.image}" alt="${escapeText(n.caption)}">
        <figcaption>${n.photoSource?`<a href="${n.photoSource}">${escapeText(n.caption)}</a>`:escapeText(n.caption)}</figcaption>
      </figure>`
    }
    function show(i){
      current=(i+timeline.length)%timeline.length
      const n=timeline[current], paper=el('p-note')
      const external=!!n.source
      picker.value=String(monthOf(n))
      el('p-graph').hidden=el('p-channel-source').hidden=external
      album.hidden=el('p-archive-source').hidden=!external
      const name=external?n.author:people[n.sender].name
      const person=external?people.findIndex(p=>p.name===name):n.sender
      const photo=person<0?'<img src="/2026/report/commonshub-icon.svg" alt="">':face(person)
      const credit=external?n.credit:'thanked '+n.address
      const mark=n.quote?escapeText(n.quote).replace(/(🙏 )+🙏/,'<span class="p-hands" role="img" aria-label="seven folded hands">🙏 🙏 🙏 🙏 🙏 🙏 🙏</span>'):''
      paper.dataset.size=n.quote?.length>80?'long':n.quote?'short':'story'
      paper.dataset.tint=['honey','lilac','lime','cream'][current%4]
      paper.innerHTML=`<div class="p-stamp"><span>${n.when} 2026</span><span>${n.quote?'In their words':'In brief'}</span></div>
        <div class="p-story">
         ${n.quote?`<blockquote>“${mark}”</blockquote>`:''}
         ${n.story?`<p>${escapeText(n.story)}</p>`:''}
        </div>
        <div class="p-signed"><span class="p-face">${photo}</span>
          <div><b>${escapeText(name)}</b> ${escapeText(credit)}
            ${external?`<a class="p-credit" href="${n.url}">${escapeText(n.source)}</a>`:''}
          </div>
        </div>`
      if(external){showArchive(n);return}
      lastNetworkNote=current
      el('p-traces').innerHTML=n.to.map(id=>`<path d="${link(n.sender,id)}" pathLength="1"/>`).join('')
      buttons.forEach((b,j)=>{
        b.classList.toggle('p-writer',j===n.sender)
        b.classList.toggle('p-reader',n.to.includes(j))
      })
    }
    function pick(person){
      const ids=timeline.map((n,i)=>i).filter(i=>timeline[i].sender===person||timeline[i].to?.includes(person))
      // For a new face favour a personal note over one addressed to a group.
      ids.sort((a,b)=>timeline[a].to.length-timeline[b].to.length)
      show(ids[(ids.indexOf(current)+1)%ids.length])
      revealNote()
    }
    function revealNote(){
      const paper=el('p-note')
      if(innerWidth<=820&&paper.getBoundingClientRect().top<0)paper.scrollIntoView({block:'start'})
    }
    buttons.forEach((btn,i)=>btn.onclick=()=>pick(i))
    picker.onchange=()=>{show(timeline.findIndex(n=>monthOf(n)===Number(picker.value)));revealNote()}
    el('p-resume').onclick=()=>{
      show(lastNetworkNote)
      picker.focus({preventScroll:true})
      revealNote()
    }
    el('p-back').onclick=()=>show(current-1)
    el('p-next').onclick=()=>show(current+1)
    const slug=location.hash.split('/')[2]
    const start=months.findIndex(m=>m.toLowerCase()===slug)
    show(start>=0?timeline.findIndex(n=>monthOf(n)===start):0)
  }
  return {view,bind}
})()

function nextYear(){
  return `<section class="tomorrow" id="vision" tabindex="-1" aria-labelledby="vision-title">
    <div class="vision-copy">
      <div class="label">Looking ahead to 2027</div>
      <h2 id="vision-title">A sovereign common</h2>
      <p>Brussels needs more open civic spaces. Places where you can walk in without buying anything, meet your neighbours and call a meeting about the street you share.</p>
      <p>Who pays the rent on a room you can walk into for free? At the Hub, renting out rooms upstairs helps pay for the space we share downstairs. It’s one way to make a common <strong>financially sustainable</strong> without relying on unpredictable subsidies.</p>
      <p>We also need to be <strong>digitally sovereign</strong>. Our digital overlords have every incentive to keep us connected to them. We want to stay connected to each other.</p>
      <p>That’s why we’re building <a href="https://openbelfry.org/slides" aria-label="Open Belfry slides">Open Belfry</a>, our own digital infrastructure. Imagine a neighbourhood that runs its own calendar, sends out its own invitations and decides together what happens to its data. We’ll try it out at <a href="https://opensourcevillage.org/">Open Source Village</a>, here at the Hub from 25 January to 5 February 2027.</p>
    </div>
    <a class="village-card" href="https://opensourcevillage.org/" aria-label="Join Open Source Village at Commons Hub Brussels, 25 January to 5 February 2027">
      <img src="/2026/report/open-source-village-2027.png" width="1200" height="630" loading="lazy" alt="Join the Open Source Village at Commons Hub Brussels, 25 January to 5 February 2027">
      <span>opensourcevillage.org</span>
    </a>
    <div class="vision-closing">
      <p>We’d also love to <strong>teach more</strong> and share what we’ve learned. This year, a few of us from the Hub spent a week exploring the commons, sustainability and AI with a group of Italian teachers. It was a joy to teach together. More of that in 2027!</p>
      <a class="vision-invite" href="mailto:hello@commonshub.brussels?subject=Teaching%20and%20learning%20at%20the%20Hub%20in%202027">What would you like to teach or learn?</a>
      <p>And as always, more community events and more circles to keep weaving relationships and building our collective resilience.</p>
      <p class="vision-motto">“Community is immunity.”</p>
    </div>
    <svg class="bell-print" viewBox="0 0 390 450" fill="none" aria-hidden="true">
      <circle cx="206" cy="219" r="165" fill="#c8bafa"/>
      <g stroke="#001309" stroke-linejoin="round" stroke-width="4.5">
        <path d="M183 115V14" />
        <path d="M183 16q32-20 62 0t59 0l-1 48q-30 20-60 0t-60 0Z" fill="#ff4c02"/>
        <path d="M184 75L72 202h224Z" fill="#001309"/>
        <path d="M184 75l-54 125h109Z" fill="#faf4ef"/>
        <path d="M90 204h190v183H90z" fill="#faf4ef"/>
        <path d="M73 187h224v20H73z" fill="#ff4c02"/>
        <path d="M120 364v-82a65 65 0 01130 0v82Z" fill="#001309"/>
        <path d="M73 348h224v24H73zM95 372h180v76H95" fill="#faf4ef"/>
        <path d="M113 386v48m35-48v48m37-48v48m37-48v48m35-48v48"/>
        <g transform="rotate(-16 185 258)">
          <circle cx="185" cy="317" r="13" fill="#ffcb46"/>
          <path d="M178 253v-13h14v13m-7-2c-50 0-19 48-49 57v9h98v-9c-30-9 1-57-49-57Z" fill="#ffcb46"/>
          <path d="M151 303h68"/>
        </g>
        <path d="M313 229l38-22m-34 51l51 3m-58 24l34 19M55 240l-34-18m32 45l-45 5m52 20l-28 24" stroke-linecap="round"/>
      </g>
      <path d="M79 26q0 46-40 46 40 0 40 44 0-44 41-44-41 0-41-46ZM329 83q0 39-35 39 35 0 35 40 0-40 36-40-36 0-36-39Z" fill="#ff4c02"/>
      <g fill="#001309" transform="translate(184 151)"><circle r="20"/><g stroke="#d6ed83" stroke-width="6"><path d="M-13 0h26M-6.5 11.3l13-22.6m-13 0l13 22.6"/></g></g>
    </svg>
  </section>`
}
