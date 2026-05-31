const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware Utama
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Konfigurasi Session Keamanan
app.use(session({
    secret: 'secret_luxury_maroon_key_2026',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

const uploadsDir = path.join(__dirname, 'public', 'uploads');
const usersFile = path.join(__dirname, 'users.json');

if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}
if (!fs.existsSync(usersFile)) {
    fs.writeFileSync(usersFile, JSON.stringify([], null, 2));
}

function getUsers() {
    try {
        const data = fs.readFileSync(usersFile, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        return [];
    }
}

function saveUsers(users) {
    fs.writeFileSync(usersFile, JSON.stringify(users, null, 2));
}

let activeSessions = [];

app.use(function (req, res, next) {
    if (req.session && req.session.user) {
        const username = req.session.user.username;
        const exists = activeSessions.find(s => s.username === username);
        
        if (!exists && username !== 'admin') {
            const timeStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
            activeSessions.push({ username: username, loginTime: timeStr });
        }
    }
    next();
});

// ====================================================================
// RUTE NAVIGASI HALAMAN (GET)
// ====================================================================
app.get('/', function (req, res) {
    if (!req.session.user) return res.redirect('/login');
    if (req.session.isAdmin) return res.redirect('/admin');
    res.sendFile(path.join(__dirname, 'views', 'index.html'));
});

app.get('/login', function (req, res) {
    res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.get('/register', function (req, res) {
    res.sendFile(path.join(__dirname, 'views', 'register.html'));
});

app.get('/reset-password', function (req, res) {
    res.sendFile(path.join(__dirname, 'views', 'reset-password.html'));
});

app.get('/admin', function (req, res) {
    if (!req.session.isAdmin) return res.redirect('/login');
    res.sendFile(path.join(__dirname, 'views', 'admin.html'));
});

app.get('/succes', function (req, res) {
    res.sendFile(path.join(__dirname, 'views', 'succes.html'));
});

// ====================================================================
// API PROSES OTENTIKASI (POST)
// ====================================================================
app.post('/auth/login', async function (req, res) {
    const { username, password } = req.body;
    
    if (username === 'admin' && password === 'admin123') {
        req.session.isAdmin = true;
        req.session.user = { username: 'admin', phone: '0000' };
        return res.json({ 
            success: true, 
            message: 'Selamat Datang Admin! Mengalihkan...',
            redirect: '/admin', url: '/admin', path: '/admin', redirectTo: '/admin'
        });
    }
    
    const users = getUsers();
    const user = users.find(u => u.username.toLowerCase() === username.toLowerCase());
    
    if (!user) return res.json({ success: false, message: 'Username tidak terdaftar!' });
    
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.json({ success: false, message: 'Kata sandi salah!' });
    
    req.session.user = { username: user.username, phone: user.phone };
    return res.json({ success: true, message: 'Akses Masuk Berhasil!', redirect: '/', url: '/', path: '/', redirectTo: '/' });
});

app.post('/auth/register', async function (req, res) {
    const { username, password, phone } = req.body;
    if (!username || !password || !phone) return res.json({ success: false, message: 'Semua kolom wajib diisi!' });
    
    const users = getUsers();
    if (users.find(u => u.username.toLowerCase() === username.toLowerCase()) || username.toLowerCase() === 'admin') {
        return res.json({ success: false, message: 'Username sudah digunakan!' });
    }
    
    const hashedPassword = await bcrypt.hash(password, 10);
    users.push({ username: username.trim(), password: hashedPassword, phone: phone.trim(), plainPassword: password });
    saveUsers(users);
    return res.json({ success: true, message: 'Pendaftaran akun berhasil!' });
});

app.post('/auth/reset-password', async function (req, res) {
    const { phone, newPassword } = req.body;
    const users = getUsers();
    const idx = users.findIndex(u => u.phone === phone.trim());
    
    if (idx === -1) return res.json({ success: false, message: 'Nomor Handphone tidak terdaftar!' });
    
    users[idx].password = await bcrypt.hash(newPassword, 10);
    users[idx].plainPassword = newPassword;
    saveUsers(users);
    return res.json({ success: true, message: 'Kata sandi berhasil diperbarui!' });
});

app.get('/auth/logout', function (req, res) {
    if (req.session.user) {
        activeSessions = activeSessions.filter(s => s.username !== req.session.user.username);
    }
    req.session.destroy(function () { res.redirect('/login'); });
});

// ====================================================================
// API ENGINE MANAJEMEN GALERI (MULTI-UPLOAD SEKALIGUS)
// ====================================================================
app.get('/api/current-user', function (req, res) {
    if (req.session.user) return res.json({ success: true, username: req.session.user.username });
    res.json({ success: false });
});

app.get('/api/gallery', function (req, res) {
    if (!req.session.user) return res.json({ success: false });
    const currentUser = req.session.user.username;
    
    fs.readdir(uploadsDir, function (err, files) {
        if (err) return res.json({ success: true, files: [] });
        const userFiles = files.filter(f => f.startsWith(currentUser + '-')).map(f => ({ name: f, url: `/uploads/${f}` }));
        res.json({ success: true, files: userFiles });
    });
});

app.post('/api/upload', function (req, res) {
    if (!req.session.user) return res.status(401).json({ success: false });
    const currentUser = req.session.user.username;
    
    const storage = multer.diskStorage({
        destination: (req, file, cb) => cb(null, uploadsDir),
        filename: (req, file, cb) => {
            const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
            cb(null, `${currentUser}-${uniqueSuffix}${path.extname(file.originalname)}`);
        }
    });
    
    const upload = multer({ storage: storage }).array('galleryFile', 20);
    
    upload(req, res, function (err) {
        if (err) {
            return res.json({ success: false, message: 'Gagal mengunggah file!' });
        }
        if (!req.files || req.files.length === 0) {
            return res.json({ success: false, message: 'Silakan pilih file terlebih dahulu!' });
        }
        res.json({ success: true, message: `${req.files.length} berkas foto berhasil disimpan!` });
    });
});

app.post('/api/gallery/delete', function (req, res) {
    if (!req.session.user) return res.json({ success: false });
    const { filename } = req.body;
    if (!filename.startsWith(req.session.user.username + '-')) return res.json({ success: false, message: 'Akses ditolak!' });
    
    const fullPath = path.join(uploadsDir, filename);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    res.json({ success: true });
});

// ====================================================================
// API CONTROL PANEL DATA ADMIN
// ====================================================================
app.get('/admin/api/data', function (req, res) {
    if (!req.session.isAdmin) return res.json({ success: false });
    const allUsers = getUsers().map(u => ({ username: u.username, phone: u.phone, password: u.plainPassword }));
    res.json({ registered: allUsers, active: activeSessions });
});

app.post('/admin/change-password', async function (req, res) {
    if (!req.session.isAdmin) return res.json({ success: false });
    const { username, newPassword } = req.body;
    const users = getUsers();
    const idx = users.findIndex(u => u.username.toLowerCase() === username.toLowerCase());
    
    if (idx !== -1) {
        users[idx].password = await bcrypt.hash(newPassword, 10);
        users[idx].plainPassword = newPassword;
        saveUsers(users);
        return res.json({ success: true });
    }
    res.json({ success: false });
});

app.post('/admin/delete-user', function (req, res) {
    if (!req.session.isAdmin) return res.json({ success: false });
    const { username } = req.body;
    saveUsers(getUsers().filter(u => u.username.toLowerCase() !== username.toLowerCase()));
    activeSessions = activeSessions.filter(s => s.username !== username);
    try {
        fs.readdirSync(uploadsDir).forEach(f => { if (f.startsWith(username + '-')) fs.unlinkSync(path.join(uploadsDir, f)); });
    } catch (e) {}
    res.json({ success: true });
});

app.listen(PORT, function () {
    console.log(`==================================================`);
    console.log(` SERVER AKTIF & MULTI-UPLOAD BERHASIL             `);
    console.log(` URL Aplikasi: http://localhost:${PORT}/login     `);
    console.log(`==================================================`);
});