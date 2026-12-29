const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createApp,createMemoryStore} = require('../index');
test('registration, login, validation, CRUD and account isolation', async t => {
  const server=createApp({store:createMemoryStore(),secret:'test-only-secret-not-for-production'}).listen(0,'127.0.0.1');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  async function call(path,method='GET',body,token){
    const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,data:response.status===204?null:await response.json()};
  }
  assert.equal((await call('/api/health')).data.mode,'memory');
  assert.equal((await call('/api/task')).status,401);
  assert.equal((await call('/api/user/register','POST',{email:'invalid',password:'bad'})).status,400);
  const a=await call('/api/user/register','POST',{email:'a@example.test',password:'password123'});
  assert.equal(a.status,201);
  assert.equal((await call('/api/user/register','POST',{email:'a@example.test',password:'password123'})).status,409);
  assert.equal((await call('/api/user/login','POST',{email:'a@example.test',password:'wrongpassword'})).status,401);
  const login=await call('/api/user/login','POST',{email:'a@example.test',password:'password123'});
  assert.equal(login.status,200);const token=login.data.token;
  const b=await call('/api/user/register','POST',{email:'b@example.test',password:'password123'});
  const other=b.data.token;
  assert.equal((await call('/api/task','POST',{title:' '},token)).status,400);
  const created=await call('/api/task','POST',{title:'Prepare portfolio'},token);
  assert.equal(created.status,201);const id=created.data.id;
  assert.equal((await call('/api/task','GET',undefined,token)).data.length,1);
  assert.equal((await call('/api/task','GET',undefined,other)).data.length,0);
  assert.equal((await call('/api/task/'+id,'PATCH',{completed:true},other)).status,404);
  assert.equal((await call('/api/task/'+id,'PATCH',{completed:'true'},token)).status,400);
  const update=await call('/api/task/'+id,'PATCH',{completed:true,title:'Portfolio ready'},token);
  assert.equal(update.data.completed,true); assert.equal(update.data.title,'Portfolio ready');
  assert.equal((await call('/api/task/'+id,'DELETE',undefined,other)).status,404);
  assert.equal((await call('/api/task/'+id,'DELETE',undefined,token)).status,204);
  assert.equal((await call('/api/task','GET',undefined,token)).data.length,0);
});
