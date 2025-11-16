const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');

const app = express();
const server = http.createServer(app);

// Enable CORS for all origins
app.use(cors({
  origin: "*",
  methods: ["GET", "POST", "PUT", "DELETE"],
  credentials: false
}));

const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
    credentials: false
  }
});

// Store active rooms and users
const rooms = new Map();

io.on('connection', (socket) => {
  console.log('New client connected:', socket.id);

  // Join a room with a common phrase
  socket.on('join-room', ({ roomCode, username }) => {
    const room = roomCode.toLowerCase().trim();
    
    socket.join(room);
    socket.roomCode = room;
    socket.username = username;

    // Initialize room if it doesn't exist
    if (!rooms.has(room)) {
      rooms.set(room, new Set());
    }
    
    // Add user to room
    rooms.get(room).add({ id: socket.id, username });

    // Notify user they joined
    socket.emit('joined-room', { room, username });

    // Notify others in the room
    socket.to(room).emit('user-joined', {
      username,
      message: `${username} joined the chat`,
      timestamp: new Date().toISOString()
    });

    // Send current user count
    const userCount = rooms.get(room).size;
    io.to(room).emit('user-count', userCount);

    console.log(`${username} joined room: ${room}`);
  });

  // Handle chat messages
  socket.on('send-message', (data) => {
    const { message, username, roomCode } = data;
    
    const messageData = {
      id: Date.now() + Math.random(),
      username,
      message,
      timestamp: new Date().toISOString(),
      senderId: socket.id
    };

    // Broadcast to all users in the room including sender
    io.to(roomCode).emit('receive-message', messageData);
    
    console.log(`Message in ${roomCode} from ${username}: ${message}`);
  });

  // Handle typing indicator
  socket.on('typing', ({ username, roomCode, isTyping }) => {
    socket.to(roomCode).emit('user-typing', { username, isTyping });
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
    
    if (socket.roomCode && socket.username) {
      const room = rooms.get(socket.roomCode);
      if (room) {
        // Remove user from room
        room.forEach(user => {
          if (user.id === socket.id) {
            room.delete(user);
          }
        });

        // Notify others
        socket.to(socket.roomCode).emit('user-left', {
          username: socket.username,
          message: `${socket.username} left the chat`,
          timestamp: new Date().toISOString()
        });

        // Update user count
        const userCount = room.size;
        io.to(socket.roomCode).emit('user-count', userCount);

        // Clean up empty rooms
        if (room.size === 0) {
          rooms.delete(socket.roomCode);
        }
      }
    }
  });
});

// Health check endpoint
app.get('/', (req, res) => {
  res.json({ 
    status: 'Server is running',
    activeRooms: rooms.size,
    timestamp: new Date().toISOString()
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
