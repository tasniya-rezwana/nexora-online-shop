const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');

const app = express();
const db = new Database(path.join(__dirname, 'nexora.sqlite'));
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT NOT NULL, price REAL NOT NULL, stock INTEGER NOT NULL DEFAULT 0, image TEXT DEFAULT '', description TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, items_json TEXT NOT NULL, total REAL NOT NULL, payment_method TEXT NOT NULL, payment_status TEXT NOT NULL DEFAULT 'unpaid', order_status TEXT NOT NULL DEFAULT 'New', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`);

const username = process.env.ADMIN_USERNAME || 'admin';
const password = process.env.ADMIN_PASSWORD || 'ChangeThisStrongPassword123!';
if (!db.prepare('SELECT id FROM admins WHERE username=?').get(username)) {
  db.prepare('INSERT INTO admins(username,password_hash) VALUES(?,?)').run(username, bcrypt.hashSync(password, 12));
}
if (db.prepare('SELECT COUNT(*) AS n FROM products').get().n === 0) {
  const add = db.prepare('INSERT INTO products(name,category,price,stock,image,description) VALUES(?,?,?,?,?,?)');
  add.run('Everyday Backpack','Fashion',1850,12,'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=700','A practical everyday backpack.');
  add.run('Wireless Headphones','Electronics',2490,8,'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=700','Enjoy your favourite music.');
  add.run('Minimal Wrist Watch','Accessories',3200,6,'https://images.unsplash.com/photo-1524805444758-089113d48a6d?w=700','A timeless everyday look.');
}

app.use(helmet({contentSecurityPolicy:false}));
app.use(express.json({limit:'1mb'}));
app.use(express.urlencoded({extended:false}));
app.use(session({
  secret: process.env.SESSION_SECRET || 'development-only-change-this-secret',
  resave:false, saveUninitialized:false,
  cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:8*60*60*1000}
}));
app.use(express.static(path.join(__dirname,'public')));
const loginLimiter = rateLimit({windowMs:15*60*1000,max:10,standardHeaders:true,legacyHeaders:false});
const adminOnly = (req,res,next)=>req.session.admin ? next() : res.status(401).json({error:'Admin login required.'});

app.get('/api/products',(req,res)=>res.json(db.prepare('SELECT * FROM products ORDER BY id DESC').all()));
app.post('/api/orders',(req,res)=>{
  const {name,phone,address,items,paymentMethod}=req.body;
  if(!name||!phone||!address||!Array.isArray(items)||!items.length) return res.status(400).json({error:'Please complete all checkout details.'});
  if(!['COD','ONLINE'].includes(paymentMethod)) return res.status(400).json({error:'Invalid payment method.'});
  let total=0; const confirmed=[];
  const tx=db.transaction(()=>{
    for(const line of items){
      const p=db.prepare('SELECT * FROM products WHERE id=?').get(Number(line.id));
      const qty=Number(line.quantity);
      if(!p||!Number.isInteger(qty)||qty<1||qty>p.stock) throw new Error('A product is unavailable or has insufficient stock.');
      total+=p.price*qty; confirmed.push({id:p.id,name:p.name,price:p.price,quantity:qty});
      db.prepare('UPDATE products SET stock=stock-? WHERE id=?').run(qty,p.id);
    }
    const info=db.prepare(`INSERT INTO orders(customer_name,phone,address,items_json,total,payment_method,payment_status) VALUES(?,?,?,?,?,?,?)`)
      .run(name.trim(),phone.trim(),address.trim(),JSON.stringify(confirmed),total,paymentMethod,paymentMethod==='COD'?'pay-on-delivery':'pending-gateway');
    return info.lastInsertRowid;
  });
  try { const id=tx(); res.status(201).json({message:'Order received.',orderId:id,total,paymentStatus:paymentMethod==='COD'?'Pay on delivery':'Payment pending'}); }
  catch(e){res.status(400).json({error:e.message});}
});

app.post('/api/admin/login',loginLimiter,(req,res)=>{
  const {username,password}=req.body;
  const admin=db.prepare('SELECT * FROM admins WHERE username=?').get(username);
  if(!admin||!bcrypt.compareSync(password||'',admin.password_hash)) return res.status(401).json({error:'Incorrect username or password.'});
  req.session.admin={id:admin.id,username:admin.username}; res.json({ok:true,username:admin.username});
});
app.post('/api/admin/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/admin/me',(req,res)=>res.json({loggedIn:!!req.session.admin,username:req.session.admin?.username||null}));
app.get('/api/admin/orders',adminOnly,(req,res)=>res.json(db.prepare('SELECT * FROM orders ORDER BY id DESC').all()));
app.patch('/api/admin/orders/:id',adminOnly,(req,res)=>{
  const allowed=['New','Processing','Shipped','Delivered','Cancelled'];
  if(!allowed.includes(req.body.status)) return res.status(400).json({error:'Invalid order status.'});
  const info=db.prepare('UPDATE orders SET order_status=? WHERE id=?').run(req.body.status,Number(req.params.id));
  if(!info.changes) return res.status(404).json({error:'Order not found.'});
  res.json({ok:true});
});
app.post('/api/admin/products',adminOnly,(req,res)=>{
  const p=req.body;
  if(!p.name?.trim()||!p.category?.trim()||!Number.isFinite(Number(p.price))||Number(p.price)<0) return res.status(400).json({error:'Name, category and valid price are required.'});
  const info=db.prepare('INSERT INTO products(name,category,price,stock,image,description) VALUES(?,?,?,?,?,?)')
    .run(p.name.trim(),p.category.trim(),Number(p.price),Math.max(0,Number(p.stock)||0),p.image||'',p.description||'');
  res.status(201).json(db.prepare('SELECT * FROM products WHERE id=?').get(info.lastInsertRowid));
});
app.put('/api/admin/products/:id',adminOnly,(req,res)=>{
  const p=req.body;
  if(!p.name?.trim()||!p.category?.trim()||!Number.isFinite(Number(p.price))||Number(p.price)<0) return res.status(400).json({error:'Name, category and valid price are required.'});
  const info=db.prepare('UPDATE products SET name=?,category=?,price=?,stock=?,image=?,description=? WHERE id=?')
    .run(p.name.trim(),p.category.trim(),Number(p.price),Math.max(0,Number(p.stock)||0),p.image||'',p.description||'',Number(req.params.id));
  if(!info.changes) return res.status(404).json({error:'Product not found.'});
  res.json(db.prepare('SELECT * FROM products WHERE id=?').get(Number(req.params.id)));
});
app.delete('/api/admin/products/:id',adminOnly,(req,res)=>{
  const info=db.prepare('DELETE FROM products WHERE id=?').run(Number(req.params.id));
  if(!info.changes) return res.status(404).json({error:'Product not found.'});
  res.json({ok:true});
});
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
const port=Number(process.env.PORT)||3000;
app.listen(port,()=>console.log(`NEXORA running at http://localhost:${port}`));
