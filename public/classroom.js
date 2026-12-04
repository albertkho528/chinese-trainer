const skillNames = {
  shape: 'Character recognition', sound: 'Character pronunciation', meaning: 'Word meanings',
  reading: 'Reading comprehension', listening: 'Listening comprehension',
  pinyin: 'Hanzi to pinyin', fromPinyin: 'Pinyin to Hanzi', order: 'Sentence order',
  tones: 'Tone recognition', components: 'Character components',
};
const levels = {
  strong: 'Strength', practice: 'Needs practice', developing: 'Developing', insufficient: 'Gathering evidence',
};

function node(tag, text, style) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (style) el.className = style;
  return el;
}
function link(text, href) {
  const el = node('a', text, 'cr-link');
  el.href = href;
  return el;
}
function button(text, onClick, secondary = false) {
  const el = node('button', text, secondary ? 'cr-secondary' : 'cr-primary');
  el.type = 'button'; el.onclick = onClick;
  return el;
}
function panel(title, help) {
  const box = node('section', undefined, 'cr-card');
  box.append(node('h2', title));
  if (help) box.append(node('p', help, 'cr-muted'));
  return box;
}
function field(title, name, max, hint) {
  const label = node('label', title);
  const input = node('input');
  input.name = name; input.maxLength = max; input.required = true;
  input.autocomplete = 'off'; input.spellcheck = false;
  if (hint) input.placeholder = hint;
  label.append(input); return label;
}
const plural = (n, noun) => n+' '+noun+(n===1 ? '' : 's');

export function summarizeSkills(skills = []) {
  const measured = skills.filter(row => Object.hasOwn(skillNames,row.skill) && row.attempts > 0 && row.status !== 'insufficient');
  const ordered = [...measured].sort((a,b) => a.accuracy-b.accuracy || b.attempts-a.attempts);
  const focus = ordered.find(s => s.status === 'practice') || ordered.find(s => s.status === 'developing');
  const strength = [...ordered].reverse().find(s => s.status === 'strong');
  return {focus, strength};
}

function evidence(row) {
  if (!row.attempts || row.accuracy == null) return 'No attempts yet';
  return row.correct+' of '+row.attempts+' correct ('+row.accuracy+'%)';
}
function evidenceView(skills, subject) {
  const view = node('div', undefined, 'cr-evidence');
  const rows = (Array.isArray(skills)?skills:[]).filter(s => Object.hasOwn(skillNames,s.skill));
  const {focus,strength} = summarizeSkills(rows);
  const lead = node('div', undefined, 'cr-findings');
  const finding = (heading,row,empty) => {
    const box = node('section');
    box.append(node('h4',heading), node('strong',row ? skillNames[row.skill] : empty));
    if (row) box.append(node('small',evidence(row)), node('p',row.recommendation || ''));
    return box;
  };
  lead.append(finding('Strength',strength,'No established strength yet'),
    finding('Next practice focus',focus,'No priority identified yet'));
  view.append(lead);
  if (!rows.some(s => s.attempts > 0)) {
    view.append(node('p',subject==='class' ? 'Class insights appear after enrolled learners complete tracked practice.' : 'Complete tracked practice to see skill accuracy and recommendations.', 'cr-muted'));
    return view;
  }
  const list = node('ul', undefined, 'cr-skills');
  for (const row of rows) {
    if (!row.attempts) continue;
    const li = node('li');
    const name = node('div', undefined,'cr-skill-title');
    name.append(node('strong',skillNames[row.skill]),node('span',levels[row.status] || levels.insufficient,'cr-tag'));
    li.append(name,node('small',evidence(row)));
    if (row.recommendation && row.skill !== focus?.skill && row.skill !== strength?.skill) li.append(node('p',row.recommendation));
    list.append(li);
  }
  view.append(list); return view;
}

async function api(action,payload={},signal) {
  const response = await fetch('/api/classroom/'+action,{
    method:'POST', credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal,
  });
  const result = await response.json().catch(()=>({}));
  if (!response.ok) throw Object.assign(new Error(result.error || 'The classroom service could not complete the request.'),{status:response.status});
  return result;
}
export function mountClassroom(root) {
  if (!document.querySelector('[data-classroom-styles]')) {
    const css = node('link'); css.rel = 'stylesheet'; css.href = '/classroom.css'; css.dataset.classroomStyles = ''; document.head.append(css);
  }
  const abort = new AbortController();
  const wrap = node('div',undefined,'cr-page');
  const intro = node('header',undefined,'intro');
  const subtitle = node('p','Study together and follow your learning progress.');
  intro.append(node('h1','Classroom'),subtitle);
  const status = node('p','','cr-status'); status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
  const body = node('div',undefined,'cr-body');
  wrap.append(intro,status,body);root.replaceChildren(wrap);
  let snapshot;
  let busy = false;

  const call = (action,payload) => api(action,payload,abort.signal);
  async function run(work) {
    if (busy || abort.signal.aborted) return;
    busy = true; wrap.setAttribute('aria-busy','true');status.textContent='';
    try { await work(); }
    catch(error) {
      if (abort.signal.aborted) return;
      if (error.status === 401) {
        const box = panel('Sign in to Classroom','Connect your account to join a class and share learning results with your teacher.');
        box.append(link('Open Account','#account')); body.replaceChildren(box);
      } else {
        status.textContent = error instanceof TypeError ? 'Could not reach Classroom. Check your connection and try again.' : error.message;
        if (!body.childElementCount) body.append(button('Try again',()=>run(refresh),true));
      }
    } finally {busy=false;wrap.removeAttribute('aria-busy');}
  }
  function form(box,fields,label,submit) {
    const el = node('form',undefined,'cr-form'), action=node('button',label,'cr-primary');
    action.type='submit'; el.append(...fields,action);
    el.onsubmit = event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(el));
      for (const key of Object.keys(data)) data[key]=String(data[key]).trim();
      if (Object.values(data).some(v=>!v)) {status.textContent='Fill in each field to continue.';return;}
      run(()=>submit(data,el));
    };
    box.append(el);
  }
  async function refresh() {
    snapshot = await call('snapshot',{});
    if (!abort.signal.aborted) dashboard();
  }
  function teacherClass(room) {
    const row=node('div',undefined,'cr-classrow'),info=node('div');
    info.append(node('h3',room.name));
    if (room.teacherName) info.append(node('p','Teacher · '+room.teacherName,'cr-muted'));
    if (room.joinCode) info.append(node('code','Join code · '+room.joinCode,'cr-code'));
    row.append(info,button('View report',()=>run(()=>report(room.id)),true));
    return row;
  }
  function studentClass(room) {
    const row=node('div',undefined,'cr-classrow'), info=node('div');
    info.append(node('h3',room.name));
    if (room.teacherName) info.append(node('p','Teacher · '+room.teacherName,'cr-muted'));
    const actions=node('div',undefined,'cr-actions');
    const leave=button('Leave class',()=>{
      actions.replaceChildren(node('span','Leave '+room.name+'?'),button('Keep membership',()=>actions.replaceChildren(leave),true),
        button('Leave',()=>run(async()=>{await call('leave',{id:room.id});await refresh();status.textContent='You left the class.';}),true));
    },true);
    actions.append(leave);row.append(info,actions);return row;
  }
  function dashboard() {
    body.replaceChildren();
    const role=snapshot.role;
    const isTeacher=role==='teacher', isAdmin=role==='admin';
    subtitle.textContent=isAdmin ? 'Manage teaching access for verified accounts.' : isTeacher ? 'Manage your classes and see which skills need practice.' : 'Join a class to share practice results with your teacher.';
    if (isAdmin) {
      const roles=panel('Teaching access','Enter the player ID shown in the learner’s Account. Only the designated administrator can change teaching access.');
      const roleLabel=node('label','Account role'), select=node('select');select.name='role';
      for (const [value,text] of [['teacher','Teacher'],['student','Student']]) {const opt=node('option',text);opt.value=value;select.append(opt);}
      roleLabel.append(select);
      form(roles,[field('Player ID (friend code)','code',32),roleLabel],'Save role',async data=>{
        await call('setRole',data);await refresh();status.textContent='Role updated for '+data.code+'.';
      });
      body.append(roles);
    }
    if (isTeacher || isAdmin) {
      const create=panel('Create a class','Choose a class name your learners will recognize. Share its join code to invite them.');
      form(create,[field('Class name','name',80,'e.g. Monday Mandarin')],'Create class',async data=>{
        const room=await call('create',data);await refresh();status.textContent='Class created.'+(room.joinCode?' Join code '+room.joinCode+'.':'');
      });
      body.append(create);
    }
    if (!isTeacher && !isAdmin) {
      const join=panel('Join a class','Use your teacher’s code. Joining gives that teacher access to your practice totals, strengths, and areas for improvement.');
      form(join,[field('Class join code','code',32)],'Join class',async data=>{
        await call('join',data);await refresh();status.textContent='You joined the class.';
      });body.append(join);
    }
    const rooms=panel('My classes');
    const classes=Array.isArray(snapshot.classes)?snapshot.classes:[];
    if (!classes.length) rooms.append(node('p',isTeacher?'Create a class to invite your first learners.':isAdmin?'No classes available.':'Your classes appear here after you join.','cr-muted'));
    for (const room of classes) rooms.append((isTeacher||isAdmin)&&room.joinCode?teacherClass(room):studentClass(room));
    body.append(rooms);
    if (!isTeacher&&!isAdmin) {
      const insights=panel('My learning insights');
      insights.append(evidenceView(snapshot.skills,'student'));body.append(insights);
    }
    const account=node('p',undefined,'cr-account');
    if (snapshot.code) account.append(node('span','Your player ID '),node('code',snapshot.code,'cr-code'));
    account.append(link('Open Account','#account'),button('Refresh classroom',()=>run(refresh),true));body.append(account);
  }
  async function report(id) {
    const result=await call('report',{id});
    if (abort.signal.aborted) return;
    body.replaceChildren();
    const top=panel(result.name);
    top.prepend(button('Back to classes',dashboard,true));
    if (result.joinCode) top.append(node('p','Class join code'),node('code',result.joinCode,'cr-code'));
    const insights=panel('Class learning insights','Accuracy uses the first answer to each distinct item recorded during enrollment. At least three attempts are needed to identify a practice focus.');
    insights.append(evidenceView(result.skills,'class'));
    const students=result.students||[];
    const roster=panel('Student roster',plural(students.length,'enrolled learner'));
    if (!students.length) roster.append(node('p','Share the class join code with learners to start collecting practice results.'));
    for (const pupil of students) {
      const detail=node('details',undefined,'cr-student'), summary=node('summary');
      summary.append(node('span',pupil.name),node('small',pupil.code));
      detail.append(summary,evidenceView(pupil.skills,'student')); roster.append(detail);
    }
    body.append(top,insights,roster);status.textContent='Class report opened.';
  }
  status.textContent='Loading classroom…';run(refresh);
  return ()=>abort.abort();
}
