    const express = require('express');
    const router = express.Router();
    const { createRoom, getRoom } = require('../controllers/roomController');
    const auth = require('../middleware/auth');

    // These match the api.js calls in your React app
    router.post('/create', createRoom);
    router.get('/:code', getRoom);

    module.exports = router;    