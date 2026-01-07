const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Card, Deck, evaluateHand, compareHands } = require('./src/pokerGame'); // Import Card and Deck

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // Allow any origin for LAN access
    methods: ["GET", "POST"],
    allowedHeaders: ["my-custom-header"],
    credentials: true
  },
});

const PORT = process.env.PORT || 3001;

// --- Game State Management ---
class GameState {
  constructor() {
    this.players = {}; // { socketId: { name: 'PlayerName', chips: 1000, socketId: '...', seatIndex: -1, ... } }
    this.deck = new Deck();
    this.gameStarted = false;
    
    this.pot = 0;
    this.communityCards = [];
    this.currentBet = 0;
    this.dealerIndex = 0;
    this.currentTurnIndex = 0; 
    this.gamePhase = 'pre-flop'; // 'pre-flop', 'flop', 'turn', 'river', 'showdown'
    this.playersLeftToAct = 0;
    this.lastAggressiveBet = 0; // Stores the size of the last raise
    this.autoStartTimer = null; // Store timer ID
    this.turnTimer = null;
    this.turnDeadline = 0; // Timestamp when current turn ends
    this.activePlayerIds = []; // Sorted list of socketIds for the current hand
  }

  addPlayer(socketId, playerName) {
    if (this.players[socketId]) {
      console.log(`Player ${playerName} (${socketId}) already exists.`);
      return false;
    }
    // Check if game is in progress? Spectators can join anytime.
    
    const isFirstPlayer = Object.keys(this.players).length === 0;
    this.players[socketId] = {
      socketId,
      name: playerName,
      chips: 1000, // Starting chips
      hand: [],
      isFolded: false,
      isAllIn: false,
      isAdmin: isFirstPlayer,
      currentRoundBet: 0,
      totalHandContribution: 0,
      seatIndex: -1, // -1 means standing/spectating
    };
    console.log(`Player ${playerName} (${socketId}) joined. Admin: ${isFirstPlayer}`);
    this.emitPlayerList();
    return true;
  }

  removePlayer(socketId) {
    if (this.players[socketId]) {
      const playerName = this.players[socketId].name;
      const wasAdmin = this.players[socketId].isAdmin;
      
      try {
          // If in an active hand, fold them before removing to advance game
          if (this.gameStarted && !this.players[socketId].isFolded && !this.players[socketId].isAllIn) {
              // Only fold if they are in the active hand (in activePlayerIds)
              if (this.activePlayerIds.includes(socketId)) {
                  console.log(`Player ${playerName} leaving mid-hand. Folding.`);
                  this.handleAction(socketId, 'fold');
              }
          }
      } catch (e) {
          console.error("Error handling player leave action:", e);
      }

      delete this.players[socketId];
      console.log(`Player ${playerName} (${socketId}) left.`);

      // Reassign admin if the admin left
      if (wasAdmin) {
        const remainingIds = Object.keys(this.players);
        if (remainingIds.length > 0) {
          this.players[remainingIds[0]].isAdmin = true;
        }
      }
      
      if (Object.keys(this.players).length === 0) {
        this.gameStarted = false;
        this.deck.reset();
        this.clearTurnTimer();
        if (this.autoStartTimer) clearInterval(this.autoStartTimer);
        this.activePlayerIds = [];
      }
      
      this.emitPlayerList();
      return true;
    }
    return false;
  }
  
  sitDown(socketId, seatIndex) {
      const player = this.players[socketId];
      if (!player) return { success: false, message: 'Player not found.' };
      if (seatIndex < 0 || seatIndex > 8) return { success: false, message: 'Invalid seat.' };
      if (this.gameStarted) return { success: false, message: 'Cannot switch seats during a game.' };
      
      // Check if seat taken
      const isTaken = Object.values(this.players).some(p => p.seatIndex === seatIndex);
      if (isTaken) return { success: false, message: 'Seat already taken.' };
      
      player.seatIndex = seatIndex;
      this.emitPlayerList();
      return { success: true };
  }
  
  standUp(socketId) {
      const player = this.players[socketId];
      if (!player) return;
      player.seatIndex = -1;
      player.hand = []; // Clear hand immediately on stand up
      this.emitPlayerList();
  }

  // Starts the 20-second timer for the current player's turn
  startTurnTimer() {
    this.clearTurnTimer();
    
    if (!this.gameStarted) return;

    const currentPlayerId = this.activePlayerIds[this.currentTurnIndex];
    if (!currentPlayerId) return;
    
    // Safety check: Player might have left
    if (!this.players[currentPlayerId]) {
        console.log(`Current player ${currentPlayerId} not found. Skipping turn.`);
        this.nextTurn();
        return;
    }

    // Check if player is already all-in or folded
    if (this.players[currentPlayerId].isFolded || this.players[currentPlayerId].isAllIn) return;

    this.turnDeadline = Date.now() + 20000; // 20 seconds
    this.turnTimer = setTimeout(() => {
        const p = this.players[currentPlayerId];
        console.log(`Turn timer expired for player ${p ? p.name : 'Unknown'}. Auto-folding.`);
        this.handleAction(currentPlayerId, 'fold'); 
    }, 20000);
  }

  clearTurnTimer() {
    if (this.turnTimer) {
        clearTimeout(this.turnTimer);
        this.turnTimer = null;
    }
    this.turnDeadline = 0;
  }

  startGame(requestingSocketId) {
    const player = this.players[requestingSocketId];
    if (!player || !player.isAdmin) {
      return { success: false, message: 'Only the admin can start the game.' };
    }

    const seatedPlayers = Object.values(this.players).filter(p => p.seatIndex !== -1);
    if (seatedPlayers.length < 2) {
      return { success: false, message: 'Need at least 2 seated players to start.' };
    }

    if (this.gameStarted || this.autoStartTimer) {
        return { success: false, message: 'Game is already starting or in progress.' };
    }

    let countdown = 5;
    io.emit('gameStarting', { countdown });
    io.emit('chat message', { sender: 'System', text: `Game starting in ${countdown}...` });

    this.autoStartTimer = setInterval(() => {
        countdown--;
        if (countdown > 0) {
            io.emit('gameStarting', { countdown });
        } else {
            clearInterval(this.autoStartTimer);
            this.autoStartTimer = null;
            this.startNewHand();
        }
    }, 1000);

    return { success: true };
  }

  updatePlayerChips(requestingSocketId, targetSocketId, newChips) {
    const player = this.players[requestingSocketId];
    if (!player || !player.isAdmin) {
        return { success: false, message: 'Only the admin can update chips.' };
    }
    if (this.gameStarted) {
        return { success: false, message: 'Cannot update chips while game is in progress.' };
    }
    
    const targetPlayer = this.players[targetSocketId];
    if (!targetPlayer) return { success: false, message: 'Player not found.' };

    const chips = parseInt(newChips);
    if (isNaN(chips) || chips < 0) return { success: false, message: 'Invalid chip amount.' };

    targetPlayer.chips = chips;
    this.emitPlayerList();
    return { success: true };
  }

  stopGame(requestingSocketId) {
    const player = this.players[requestingSocketId];
    if (!player || !player.isAdmin) {
        return { success: false, message: 'Only the admin can stop the game.' };
    }

    this.clearTurnTimer();

    if (this.autoStartTimer) {
        clearInterval(this.autoStartTimer);
        this.autoStartTimer = null;
    }

    if (this.gameStarted) {
        for (const id of this.activePlayerIds) {
            if (this.players[id]) {
                this.players[id].chips += this.players[id].totalHandContribution;
                this.players[id].currentRoundBet = 0;
                this.players[id].totalHandContribution = 0;
                this.players[id].hand = [];
                this.players[id].isFolded = false;
                this.players[id].isAllIn = false;
            }
        }
        this.pot = 0;
        this.communityCards = [];
        this.currentBet = 0;
        this.gameStarted = false;
    }

    io.emit('gameStopped');
    io.emit('chat message', { sender: 'System', text: 'Game stopped by Admin. Chips refunded.' });
    this.emitPlayerList();
    return { success: true };
  }

  startNewHand() {
    // Get seated players sorted by seat index
    const seatedPlayers = Object.values(this.players)
        .filter(p => p.seatIndex !== -1 && p.chips > 0)
        .sort((a, b) => a.seatIndex - b.seatIndex);

    if (seatedPlayers.length < 2) {
      console.log('Not enough seated players to start new hand.');
      this.gameStarted = false;
      this.activePlayerIds = [];
      return;
    }

    this.activePlayerIds = seatedPlayers.map(p => p.socketId);
    this.gameStarted = true;
    this.deck.reset();
    this.deck.shuffle();

    this.pot = 0;
    this.communityCards = [];
    this.currentBet = 0;
    this.gamePhase = 'pre-flop';
    this.playersLeftToAct = this.activePlayerIds.length;
    this.lastAggressiveBet = 0;

    // Rotate dealer
    this.dealerIndex = (this.dealerIndex + 1) % this.activePlayerIds.length;

    // Determine Blinds
    const sbAmount = 10;
    const bbAmount = 20;
    let sbIndex, bbIndex;

    if (this.activePlayerIds.length === 2) {
      sbIndex = this.dealerIndex;
      bbIndex = (this.dealerIndex + 1) % this.activePlayerIds.length;
    } else {
      sbIndex = (this.dealerIndex + 1) % this.activePlayerIds.length;
      bbIndex = (this.dealerIndex + 2) % this.activePlayerIds.length;
    }

    // Apply Blinds
    const sbPlayer = this.players[this.activePlayerIds[sbIndex]];
    const bbPlayer = this.players[this.activePlayerIds[bbIndex]];

    // Deduct SB
    let sbDed = (sbPlayer.chips < sbAmount) ? sbPlayer.chips : sbAmount;
    sbPlayer.chips -= sbDed;
    sbPlayer.currentRoundBet = sbDed;
    sbPlayer.totalHandContribution = sbDed;
    if (sbPlayer.chips === 0) sbPlayer.isAllIn = true;
    this.pot += sbDed;

    // Deduct BB
    let bbDed = (bbPlayer.chips < bbAmount) ? bbPlayer.chips : bbAmount;
    bbPlayer.chips -= bbDed;
    bbPlayer.currentRoundBet = bbDed;
    bbPlayer.totalHandContribution = bbDed;
    if (bbPlayer.chips === 0) bbPlayer.isAllIn = true;
    this.pot += bbDed;

    this.currentBet = Math.max(sbPlayer.currentRoundBet, bbPlayer.currentRoundBet);
    if (this.currentBet < bbAmount && !bbPlayer.isAllIn) this.currentBet = bbAmount;
    this.lastAggressiveBet = this.currentBet; 

    // Start action with UTG
    this.currentTurnIndex = (bbIndex + 1) % this.activePlayerIds.length;

    // Deal
    for (const playerId of this.activePlayerIds) {
      this.players[playerId].hand = this.deck.deal(2);
      this.players[playerId].isFolded = false;
      if (playerId !== this.activePlayerIds[sbIndex] && playerId !== this.activePlayerIds[bbIndex]) {
         this.players[playerId].isAllIn = false;
         this.players[playerId].currentRoundBet = 0;
         this.players[playerId].totalHandContribution = 0;
      }
    }

    console.log('New hand started! Active:', this.activePlayerIds);
    this.startTurnTimer();
    this.emitGameState();
    
    for (const socketId of this.activePlayerIds) {
        io.to(socketId).emit('gameStarted', {
          hand: this.players[socketId].hand 
        });
    }
    io.emit('chat message', { sender: 'System', text: 'New hand started! Blinds posted.' });
  }

  endHand(winnerName, winAmount, winningHand) {
      this.gameStarted = false;
      this.clearTurnTimer();
      
      io.emit('handResult', {
          winner: winnerName,
          amount: winAmount,
          hand: winningHand
      });

      if (winnerName) {
          io.emit('chat message', { sender: 'System', text: `Winner: ${winnerName}. Won ${winAmount} chips.` });
      }
      
      this.autoStartTimer = setTimeout(() => {
          // Clear hands for everyone and reset phase so getPublicPlayerList hides cards
          for (const id in this.players) {
              this.players[id].hand = [];
          }
          this.gamePhase = 'ended';

          io.emit('gameEnded');
          this.emitPlayerList();
          
          io.emit('chat message', { sender: 'System', text: 'Next hand starting in 10 seconds...' });
          this.autoStartTimer = setInterval(() => { 
             clearInterval(this.autoStartTimer); 
             this.startNewHand();
          }, 10000);
      }, 5000);
  }

  handleAction(socketId, action, amount) {
    if (!this.gameStarted) return { success: false, message: 'Game not started.' };
    
    const currentPlayerId = this.activePlayerIds[this.currentTurnIndex];

    if (socketId !== currentPlayerId) {
       return { success: false, message: 'Not your turn.' };
    }

    this.clearTurnTimer();

    const player = this.players[socketId];
    let message = '';
    let actionValid = false;

    if (action === 'fold') {
      player.isFolded = true;
      message = `${player.name} folded.`;
      actionValid = true;
      this.playersLeftToAct--;
      
      const activeInHand = this.activePlayerIds.map(id => this.players[id]).filter(p => !p.isFolded);
      if (activeInHand.length === 1) {
         const winner = activeInHand[0];
         winner.chips += this.pot;
         // Send final state update
         io.emit('gameStateUpdate', {
            pot: 0,
            currentBet: 0,
            communityCards: this.communityCards,
            gamePhase: 'showdown',
            turnDeadline: 0,
            players: this.getPublicPlayerList()
         });
         this.endHand(winner.name, this.pot, null);
         return { success: true, message };
      }

    } else if (action === 'check') {
      if (this.currentBet > player.currentRoundBet) {
        return { success: false, message: 'Cannot check, must call or fold.' };
      }
      message = `${player.name} checked.`;
      actionValid = true;
      this.playersLeftToAct--;
    } else if (action === 'call') {
      const callAmount = this.currentBet - player.currentRoundBet;
      let chipsPaid = (player.chips <= callAmount) ? player.chips : callAmount;
      if (player.chips <= callAmount) { 
         player.chips = 0;
         player.isAllIn = true;
         message = `${player.name} called (All-In).`;
      } else {
        player.chips -= callAmount;
        message = `${player.name} called.`;
      }
      player.currentRoundBet += chipsPaid;
      player.totalHandContribution += chipsPaid;
      this.pot += chipsPaid;
      actionValid = true;
      this.playersLeftToAct--;
    } else if (action === 'raise') {
      const totalBetAmount = parseInt(amount);
      if (isNaN(totalBetAmount) || totalBetAmount <= 0) return { success: false, message: 'Invalid raise amount.' };

      const minRaiseTotal = this.currentBet + this.lastAggressiveBet; 
      if (totalBetAmount < minRaiseTotal) return { success: false, message: `Raise must be at least ${minRaiseTotal}.` };
      if (player.chips + player.currentRoundBet < totalBetAmount) return { success: false, message: 'Not enough chips.' };

      const diff = totalBetAmount - player.currentRoundBet; 
      player.chips -= diff;
      player.currentRoundBet = totalBetAmount;
      player.totalHandContribution += diff;
      this.pot += diff;
      this.lastAggressiveBet = totalBetAmount - this.currentBet; 
      this.currentBet = totalBetAmount; 
      message = `${player.name} raised to ${totalBetAmount}.`;
      actionValid = true;
      
      const activePlayersCount = this.activePlayerIds.filter(id => !this.players[id].isFolded && !this.players[id].isAllIn).length;
      this.playersLeftToAct = activePlayersCount - 1; 
    }

    if (actionValid) {
      this.nextTurn();
      return { success: true, message };
    } else {
      this.startTurnTimer();
      return { success: false, message: 'Invalid action.' };
    }
  }

  nextTurn() {
    if (this.playersLeftToAct <= 0) {
       this.nextPhase();
       return;
    }

    let loops = 0;
    do {
      this.currentTurnIndex = (this.currentTurnIndex + 1) % this.activePlayerIds.length;
      loops++;
    } while (
      (this.players[this.activePlayerIds[this.currentTurnIndex]].isFolded || this.players[this.activePlayerIds[this.currentTurnIndex]].isAllIn) &&
      loops < this.activePlayerIds.length
    );
    this.startTurnTimer();
    this.emitGameState();
  }

  nextPhase() {
    if (this.gamePhase === 'pre-flop') {
      this.gamePhase = 'flop';
      this.communityCards = this.deck.deal(3);
    } else if (this.gamePhase === 'flop') {
      this.gamePhase = 'turn';
      this.communityCards.push(...this.deck.deal(1));
    } else if (this.gamePhase === 'turn') {
      this.gamePhase = 'river';
      this.communityCards.push(...this.deck.deal(1));
    } else if (this.gamePhase === 'river') {
      this.gamePhase = 'showdown';
      
      const activePlayers = this.activePlayerIds.map(id => this.players[id]).filter(p => !p.isFolded);
      let bestHand = null;
      let winners = [];
      
      for (const player of activePlayers) {
        const handScore = evaluateHand(player.hand, this.communityCards);
        player.handScore = handScore; 
        
        if (!bestHand) {
          bestHand = handScore;
          winners = [player];
        } else {
          const comparison = compareHands(handScore, bestHand);
          if (comparison > 0) {
            bestHand = handScore;
            winners = [player];
          } else if (comparison === 0) {
            winners.push(player);
          }
        }
      }
      
      const splitPot = Math.floor(this.pot / winners.length);
      const winnerNames = winners.map(w => w.name).join(', ');
      
      for (const winner of winners) {
        winner.chips += splitPot;
      }
      
      this.emitGameState();
      this.endHand(winnerNames, this.pot, bestHand);
      return; 
    }

    this.currentBet = 0;
    for (const id of this.activePlayerIds) {
      this.players[id].currentRoundBet = 0;
    }
    
    this.currentTurnIndex = this.dealerIndex;
    let loops = 0;
    do {
      this.currentTurnIndex = (this.currentTurnIndex + 1) % this.activePlayerIds.length;
      loops++;
    } while (
      (this.players[this.activePlayerIds[this.currentTurnIndex]].isFolded || this.players[this.activePlayerIds[this.currentTurnIndex]].isAllIn) &&
      loops < this.activePlayerIds.length
    );

    this.playersLeftToAct = this.activePlayerIds.filter(id => !this.players[id].isFolded && !this.players[id].isAllIn).length;
    
    this.startTurnTimer();
    this.emitGameState();
  }

  getPublicPlayerList() {
      // Return all players, including spectators, but active ones need 'isTurn' status
      const allSocketIds = Object.keys(this.players);
      return allSocketIds.map(id => {
          const p = this.players[id];
          let isTurn = false;
          if (this.gameStarted && this.activePlayerIds.length > 0 && this.gamePhase !== 'showdown') {
              isTurn = (id === this.activePlayerIds[this.currentTurnIndex]);
          }
          return {
            id: p.socketId,
            name: p.name,
            chips: p.chips,
            seatIndex: p.seatIndex,
            currentRoundBet: p.currentRoundBet,
            isFolded: p.isFolded,
            isAllIn: p.isAllIn,
            isAdmin: p.isAdmin,
            isTurn: isTurn,
            hand: (this.gamePhase === 'showdown') ? p.hand : [] // Reveal hand only at showdown
          };
      });
  }

  emitPlayerList() {
      io.emit('playerListUpdate', this.getPublicPlayerList());
  }

  emitGameState() {
    io.emit('gameStateUpdate', {
      pot: this.pot,
      currentBet: this.currentBet,
      communityCards: this.communityCards,
      gamePhase: this.gamePhase,
      players: this.getPublicPlayerList(),
      lastAggressiveBet: this.lastAggressiveBet,
      turnDeadline: this.turnDeadline
    });
  }
}

const gameState = new GameState();

// --- Express Route ---
app.get('/', (req, res) => {
  res.send('<h1>Poker Server</h1>');
});

// --- Socket.IO Event Handling ---
io.on('connection', (socket) => {
  console.log('a user connected:', socket.id);

  socket.on('joinGame', (playerName) => {
    if (playerName && typeof playerName === 'string' && playerName.trim().length > 0) {
      if (gameState.addPlayer(socket.id, playerName)) {
        socket.emit('joinedGame', { success: true, message: `Welcome, ${playerName}!`, player: gameState.players[socket.id] });
        io.emit('chat message', { sender: 'System', text: `${playerName} has joined the game.` });
      } else {
        socket.emit('joinedGame', { success: false, message: 'Failed to join game.' });
      }
    } else {
      socket.emit('joinedGame', { success: false, message: 'Invalid player name.' });
    }
  });
  
  socket.on('sitDown', (seatIndex) => {
      const result = gameState.sitDown(socket.id, seatIndex);
      if (!result.success) {
          socket.emit('chat message', { sender: 'System', text: result.message });
      }
  });
  
  socket.on('standUp', () => {
      gameState.standUp(socket.id);
  });

  socket.on('startGame', () => {
    const result = gameState.startGame(socket.id);
    if (!result.success) {
      socket.emit('chat message', { sender: 'System', text: `Cannot start game: ${result.message}` });
    }
  });

  socket.on('stopGame', () => {
      const result = gameState.stopGame(socket.id);
      if (!result.success) {
          socket.emit('chat message', { sender: 'System', text: result.message });
      }
  });

  socket.on('updatePlayerChips', ({ targetId, newAmount }) => {
      const result = gameState.updatePlayerChips(socket.id, targetId, newAmount);
      if (!result.success) {
          socket.emit('chat message', { sender: 'System', text: result.message });
      }
  });

  socket.on('playerAction', ({ action, amount }) => {
    const result = gameState.handleAction(socket.id, action, amount);
    if (result.success) {
      io.emit('chat message', { sender: 'System', text: result.message });
    } else {
      socket.emit('chat message', { sender: 'System', text: `Action failed: ${result.message}` });
    }
  });

  socket.on('chat message', (msg) => {
    const player = gameState.players[socket.id];
    if (player) {
      io.emit('chat message', { sender: player.name, text: msg });
    } else {
      io.emit('chat message', { sender: `Guest`, text: msg });
    }
  });

  socket.on('disconnect', () => {
    console.log('user disconnected:', socket.id);
    const player = gameState.players[socket.id];
    if (player) {
      gameState.removePlayer(socket.id);
      io.emit('chat message', { sender: 'System', text: `${player.name} has left the game.` });
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server listening on *:${PORT}`);
});