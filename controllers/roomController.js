const Room = require('../models/Room');


// 1. CREATE: Forces a hard save to MongoDB
exports.createRoom = async (req, res) => {
  try {
    const roomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    const newRoom = new Room({ roomCode, host: req.user?.id || null, queue: [] });
    await newRoom.save(); 
    console.log(`✅ Room Saved to DB: ${roomCode}`);
    res.status(201).json(newRoom);
  } catch (err) {
    res.status(500).json({ error: "Database failed to create room" });
  }
};

// 2. FETCH: Used by the RoomPage to load initial state
exports.getRoom = async (req, res) => {
  try {
    const room = await Room.findOne({ roomCode: req.params.code.toUpperCase() });
    if (!room) return res.status(404).json({ error: "Room not found" });
    res.json(room);
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
};

// 3. ADD SONG: Fixed with 10-song limit and duplicate check
exports.addSong = async (roomCode, songData) => {
    try {
        const room = await Room.findOne({ roomCode: roomCode.toUpperCase() });
        if (!room) throw new Error("Room does not exist in Database");

        const isDuplicate = room.queue.some(song => song.videoId === songData.videoId);
        if (isDuplicate) throw new Error("This song is already in the queue");

        const userSongs = room.queue.filter(s => s.addedBy === songData.addedBy).length;
        if (userSongs >= 10) throw new Error("Queue is full! (10 song limit reached)");

        room.queue.push(songData);
        // Set auto-play if it's the first song
        if (room.queue.length === 1 && !room.nowPlaying) {
            room.nowPlaying = room.queue[0];
        }

        await room.save();
        return { queue: room.queue, nowPlaying: room.nowPlaying };
    } catch (err) {
        throw err;
    }
};

// 4. VOTE: Updated to return correct object structure { queue, nowPlaying }
exports.voteSong = async (roomCode, songId, userId) => {
    try {
        const room = await Room.findOne({ roomCode: roomCode.toUpperCase() });
        if (!room) throw new Error("Room not found");

        const song = room.queue.id(songId);
        if (!song) throw new Error("Song not found");
        
        const existingVote = song.votes.find(v => v.userId.toString() === userId);
        if (existingVote) return { queue: room.queue, nowPlaying: room.nowPlaying };

        song.votes.push({ userId });
        song.totalWeight = song.votes.length;
        
        // Democratic Sort
        room.queue.sort((a, b) => b.totalWeight - a.totalWeight);
        
        await room.save();
        return { queue: room.queue, nowPlaying: room.nowPlaying };
    } catch (err) {
        throw err;
    }
};  

exports.removeSong = async (roomCode, songId) => {
    try {
        const room = await Room.findOneAndUpdate(
            { roomCode: roomCode.toUpperCase() },
            { $pull: { queue: { _id: songId } } }, // Removes the specific song by its MongoDB ID
            { new: true }
        );
        
        if (!room) throw new Error("Room not found");
        
        // If the removed song was 'nowPlaying', clear it or move to next
        if (room.nowPlaying && room.nowPlaying._id.toString() === songId) {
            room.nowPlaying = room.queue.length > 0 ? room.queue[0] : null;
            await room.save();
        }

        return { queue: room.queue, nowPlaying: room.nowPlaying };
    } catch (err) {
        throw err;
    }
};
