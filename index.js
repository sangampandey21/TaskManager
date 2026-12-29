const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const path = require('node:path');

function createMemoryStore() {
  const users = new Map(), tasks = new Map();
  return {
    findUser: async email => users.get(email),
    createUser: async user => {
      if (users.has(user.email)) { const error = new Error('Duplicate'); error.code = 11000; throw error; }
      users.set(user.email, user); return user;
    },
    list: async owner => [...tasks.values()].filter(task => task.owner === owner).reverse(),
    create: async task => { tasks.set(task.id, task); return task; },
    update: async (owner, id, changes) => {
      const item = tasks.get(id); if (!item || item.owner !== owner) return null;
      const next = {...item, ...changes}; tasks.set(id, next); return next;
    },
    remove: async (owner, id) => {
      const item = tasks.get(id); return Boolean(item && item.owner === owner && tasks.delete(id));
    }
  };
}

async function createMongoStore(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const User = mongoose.models.TaskManagerUser || mongoose.model('TaskManagerUser', new mongoose.Schema({
    id: {type: String, required: true, unique: true},
    email: {type: String, required: true, unique: true},
    passwordHash: {type: String, required: true}
  }));
  const Task = mongoose.models.TaskManagerTask || mongoose.model('TaskManagerTask', new mongoose.Schema({
    id: {type: String, required: true, unique: true},
    owner: {type: String, required: true, index: true},
    title: {type: String, required: true},
    completed: {type: Boolean, default: false},
    createdAt: {type: String, required: true}
  }));
  await Promise.all([User.init(), Task.init()]);
  return {
    findUser: email => User.findOne({email}).lean(),
    createUser: user => User.create(user),
    list: owner => Task.find({owner}).sort({createdAt: -1}).lean(),
    create: task => Task.create(task),
    update: (owner, id, changes) => Task.findOneAndUpdate({owner, id}, {$set: changes}, {new:true, runValidators:true}).lean(),
    remove: async (owner, id) => Boolean((await Task.deleteOne({owner,id})).deletedCount)
  };
}

const publicTask = task => ({id:task.id, title:task.title, completed:task.completed, createdAt:task.createdAt});
function createApp({ store, secret, mode = 'memory' }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit:'16kb'}));
  app.use(express.static(path.join(__dirname,'public')));
  const tokenFor = user => jwt.sign({sub:user.id}, secret, {algorithm:'HS256', expiresIn:'2h'});
  const emailOf = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const validPassword = password => typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password,'utf8') <= 72;
  app.get('/api/health', (_req,res) => res.json({status:'ok', mode}));
  app.post('/api/user/register', async (req,res) => {
    const email = emailOf(req.body?.email), password = req.body?.password;
    if (!validEmail(email) || !validPassword(password)) return res.status(400).json({error:'Enter a valid email and a password of at least 8 characters (max 72 bytes).'});
    try {
      const user = await store.createUser({id:crypto.randomUUID(), email, passwordHash:await bcrypt.hash(password,12)});
      res.status(201).json({token: tokenFor(user), email});
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({error:'An account with this email already exists.'});
      throw error;
    }
  });
  app.post('/api/user/login', async (req,res) => {
    const email = emailOf(req.body?.email), password = req.body?.password;
    if (!validEmail(email) || !validPassword(password)) return res.status(401).json({error:'Invalid credentials.'});
    const user = await store.findUser(email);
    if (!user || !(await bcrypt.compare(password,user.passwordHash))) return res.status(401).json({error:'Invalid credentials.'});
    res.json({token:tokenFor(user), email});
  });
  const auth = (req,res,next) => {
    try {
      const match = /^Bearer (\S+)$/.exec(req.get('Authorization') || '');
      if (!match) throw new Error('Missing token');
      req.owner = jwt.verify(match[1],secret,{algorithms:['HS256']}).sub;
      if (typeof req.owner !== 'string') throw new Error('Invalid subject');
      next();
    } catch { res.status(401).json({error:'Please sign in.'}); }
  };
  const tasks = express.Router();
  tasks.use(auth);
  tasks.get('/', async (req,res) => res.json((await store.list(req.owner)).map(publicTask)));
  tasks.post('/', async (req,res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title || title.length > 200) return res.status(400).json({error:'Task title must contain 1–200 characters.'});
    const task = await store.create({id:crypto.randomUUID(), owner:req.owner,title,completed:false,createdAt:new Date().toISOString()});
    res.status(201).json(publicTask(task));
  });
  tasks.patch('/:id', async (req,res) => {
    const changes = {};
    if (Object.hasOwn(req.body || {},'title')) {
      const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
      if (!title || title.length > 200) return res.status(400).json({error:'Task title must contain 1–200 characters.'});
      changes.title = title;
    }
    if (Object.hasOwn(req.body || {},'completed')) {
      if (typeof req.body.completed !== 'boolean') return res.status(400).json({error:'Completed must be a boolean.'});
      changes.completed = req.body.completed;
    }
    if (!Object.keys(changes).length) return res.status(400).json({error:'No supported changes supplied.'});
    const task = await store.update(req.owner,req.params.id,changes);
    if (!task) return res.status(404).json({error:'Task not found.'});
    res.json(publicTask(task));
  });
  tasks.delete('/:id', async (req,res) => {
    if (!(await store.remove(req.owner,req.params.id))) return res.status(404).json({error:'Task not found.'});
    res.status(204).end();
  });
  app.use('/api/task',tasks);
  app.use('/api',(_req,res)=>res.status(404).json({error:'Endpoint not found.'}));
  app.use((error,_req,res,_next) => {
    if (error instanceof SyntaxError && error.status === 400) return res.status(400).json({error:'Invalid JSON.'});
    if (error.status === 413) return res.status(413).json({error:'Request too large.'});
    console.error('Request failed:',error.name);
    res.status(500).json({error:'Server error.'});
  });
  return app;
}
async function start() {
  require('dotenv').config({quiet:true});
  const uri = process.env.MONGO_URI;
  const mode = uri ? 'mongo' : 'memory';
  if ((uri || process.env.NODE_ENV === 'production') && (!uri || !process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
    throw new Error('MongoDB/production mode requires MONGO_URI and JWT_SECRET (at least 32 characters).');
  }
  const store = uri ? await createMongoStore(uri) : createMemoryStore();
  const secret = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
  const host = process.env.HOST || '127.0.0.1', port = Number(process.env.PORT || 5000);
  createApp({store,secret,mode}).listen(port,host,()=>console.log('TaskManager listening on http://'+host+':'+port+' ('+mode+' mode)'));
}
if (require.main === module) start().catch(error => {console.error('Startup failed:',error.message);process.exit(1);});
module.exports = {createApp,createMemoryStore,createMongoStore};
