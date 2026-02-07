require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const roomController = require('./controllers/roomController');

const app = express();
const server = http.createServer(app);

const allowedOrigins = [
    "http://localhost:5173", 
    process.env.FRONTEND_URL // We will set this in the Render dashboard later
];

const io = new Server(server, {
    cors: { 
        origin: allowedOrigins, 
        methods: ["GET", "POST"],
        credentials: true
    }
});

// Middleware
app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));
app.use(express.json());

// Routes
app.use('/api/music', require('./routes/musicRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/rooms', require('./routes/roomRoutes'));

// Database Connection
mongoose.connect(process.env.MONGO_URI)
.then(() => console.log("✅ DB Connected"))
.catch(err => console.error("❌ DB Error:", err));

// Memory store for active users per room
const roomUsers = new Map();

io.on('connection', (socket) => {
    console.log('Connected:', socket.id);

    // Join Room & Track Member
    socket.on('join-room', ({ roomCode, userName }) => {
        socket.join(roomCode);
        
        if (!roomUsers.has(roomCode)) roomUsers.set(roomCode, []);
        const users = roomUsers.get(roomCode);
        
        if (!users.find(u => u.id === socket.id)) {
            users.push({ id: socket.id, name: userName || 'Guest' });
        }

        io.to(roomCode).emit('update-vibers', { 
            users, 
            newUser: userName || 'Guest' 
        });
    });

    // Add Song to Queue
    socket.on('add-song', async ({ roomCode, songData }) => {
        try {
            const result = await roomController.addSong(roomCode, songData);
            io.to(roomCode).emit('update-queue', result); 
        } catch (err) {
            socket.emit('error-msg', { message: err.message });
        }
    });

    // Remove Song from Queue
    socket.on('remove-song', async ({ roomCode, songId }) => {
        try {
            const result = await roomController.removeSong(roomCode, songId);
            io.to(roomCode).emit('update-queue', result);
        } catch (err) {
            socket.emit('error-msg', { message: "Failed to remove song" });
        }
    });

    // Vote Logic
    socket.on('vote-song', async ({ roomCode, songId, userId }) => {
        try {
            const result = await roomController.voteSong(roomCode, songId, userId);
            io.to(roomCode).emit('update-queue', result);
        } catch (err) {
            socket.emit('error-msg', { message: "Vote failed" });
        }
    });

    // Playback Sync (Next Song)
    socket.on('next-song', async ({ roomCode }) => {
        try {
            const result = await roomController.skipToNext(roomCode);
            io.to(roomCode).emit('update-queue', result);
        } catch (err) {
            console.error("Playback error:", err.message);
        }
    });

    // Manual Leave Room
    socket.on('leave-room', ({ roomCode }) => {
        socket.leave(roomCode);
        
        if (roomUsers.has(roomCode)) {
            let users = roomUsers.get(roomCode);
            users = users.filter(u => u.id !== socket.id);
            roomUsers.set(roomCode, users);
            io.to(roomCode).emit('update-vibers', { users });
        }
        console.log(`User manually left: ${roomCode}`);
    });

    // Auto Cleanup on Disconnect
    socket.on('disconnecting', () => {
        socket.rooms.forEach(roomCode => {
            if (roomUsers.has(roomCode)) {
                let users = roomUsers.get(roomCode);
                users = users.filter(u => u.id !== socket.id);
                roomUsers.set(roomCode, users);
                io.to(roomCode).emit('update-vibers', { users });
            }
        });
    });
});

app.get('/health', (req, res) => res.status(200).send('OK'));
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));