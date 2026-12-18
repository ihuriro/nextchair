const test=require('node:test')
const assert=require('node:assert/strict')
const {db}=require('../src/config')
const {randomUUID}=require('node:crypto')
const app=require('../src/app')
test('Administrative access, privacy and filters',async t=>{
 if(!['127.0.0.1','localhost','::1'].includes(process.env.PGHOST)||process.env.NODE_ENV==='production')throw Error('Requires local development database')
 const server=app.listen(0,'127.0.0.1')
 await require('node:events').once(server,'listening')
 const email=randomUUID()+'@example.invalid',password=randomUUID()
 let token=''
 t.after(async()=>{server.close();await db.query('DELETE FROM users WHERE email=$1',[email]);await db.end()})
 async function request(path,code,body){
 const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)})
 assert.equal(r.status,code,path)
 return (await r.json()).data
 }
 const paths=['admin/overview','admin/users','admin/visits']
 for(const path of paths)await request(path,401)
 await request('auth/register',201,{email,password,full_name:'Admin test'})
 token=(await request('auth/login',200,{email,password})).access_token
 for(const path of paths)await request(path,403)
 await db.query("UPDATE users SET role='ADMIN' WHERE email=$1",[email])
 const overview=await request(paths[0],200)
 assert.ok(overview.total>=0)
 const users=await request('admin/users?role=ADMIN',200)
 assert.ok(users.items.length&&users.items.every(u=>u.role==='ADMIN'&&!('password_hash' in u)&&!('email' in u)))
 const visits=await request('admin/visits?kind=APPOINTMENT',200)
 assert.ok(visits.items.every(v=>v.kind==='APPOINTMENT'))
 await request('admin/visits?page=0',400)
 await request('admin/users?role=FAKE',400)
})
