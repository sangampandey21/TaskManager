const $ = id => document.getElementById(id);
let token = null;
async function api(path, method='GET', body) {
  const headers = {'Content-Type':'application/json'};
  if (token) headers.Authorization = 'Bearer '+token;
  const response = await fetch(path, {method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  if (response.status===204) return;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result;
}
const message = text => $('feedback').textContent=text;
const handle = fn => async event => {event?.preventDefault();try{await fn(event);message('');}catch(error){message(error.message);}};
async function loadTasks() {
  const tasks = await api('/api/task');
  $('summary').textContent=tasks.filter(t=>t.completed).length+' of '+tasks.length+' completed';
  $('list').replaceChildren();
  if (!tasks.length) {const p=document.createElement('p');p.textContent='No tasks yet. Add your first task.';$('list').append(p);}
  tasks.forEach(task=>{
    const row=document.createElement('div');row.className='task'+(task.completed?' done':'');
    const check=document.createElement('input');check.type='checkbox';check.checked=task.completed;check.setAttribute('aria-label','Mark '+task.title+' complete');
    check.addEventListener('change',handle(async()=>{try{await api('/api/task/'+task.id,'PATCH',{completed:check.checked});}catch(error){check.checked=task.completed;throw error;}await loadTasks();}));
    const text=document.createElement('span');text.textContent=task.title;
    const edit=document.createElement('button');edit.textContent='Edit';edit.addEventListener('click',handle(async()=>{const title=window.prompt('Edit task',task.title);if(title===null)return;await api('/api/task/'+task.id,'PATCH',{title});await loadTasks();}));
    const remove=document.createElement('button');remove.textContent='Delete';remove.addEventListener('click',handle(async()=>{await api('/api/task/'+task.id,'DELETE');await loadTasks();}));
    row.append(check,text,edit,remove);$('list').append(row);
  });
}
async function authenticate(action) {
  if (!$('login-form').reportValidity()) return;
  const data=await api('/api/user/'+action,'POST',{email:$('email').value,password:$('password').value});
  token=data.token;$('auth').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;$('password').value='';await loadTasks();
}
$('login-form').addEventListener('submit',handle(()=>authenticate('login')));
$('register').addEventListener('click',handle(()=>authenticate('register')));
$('task-form').addEventListener('submit',handle(async()=>{await api('/api/task','POST',{title:$('title').value});$('title').value='';await loadTasks();}));
$('logout').addEventListener('click',()=>{token=null;$('auth').hidden=false;$('dashboard').hidden=true;$('logout').hidden=true;$('list').replaceChildren();message('Signed out.');});
api('/api/health').then(data=>$('mode').textContent=data.mode==='mongo'?'MongoDB mode · persistent storage':'Local demo mode · data resets when the server stops').catch(()=>message('Server unavailable. Start it with npm start.'));
