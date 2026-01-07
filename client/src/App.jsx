import React, { useState, useEffect, useRef } from 'react';
import { evaluateHand } from './pokerLogic';
import { socket } from './socket';
import './App.css';

// Mappings for suits and ranks
const suitMap = {
  'H': '♥️', // Hearts
  'D': '♦️', // Diamonds
  'C': '♣️', // Clubs
  'S': '♠️'  // Spades
};

const rankMap = {
  'T': '10', // Ten
  'J': 'J',  // Jack
  'Q': 'Q',  // Queen
  'K': 'K',  // King
  'A': 'A'   // Ace
};

// SVG Avatar Icon
const UserIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" width="100%" height="100%">
    <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
  </svg>
);

function App() {
  const [isConnected, setIsConnected] = useState(socket.connected);
  const [playerName, setPlayerName] = useState('');
  const [hasJoinedGame, setHasJoinedGame] = useState(false);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState([]);
  const [players, setPlayers] = useState([]); 
  const [hand, setHand] = useState([]); 
  const [gameStarted, setGameStarted] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  const [countdownMessage, setCountdownMessage] = useState('Next Hand Starting in...');
  const [handResult, setHandResult] = useState(null);
  
  const [myHandRank, setMyHandRank] = useState('');

  // Game State from Server
  const [gameState, setGameState] = useState({
    pot: 0,
    communityCards: [],
    currentBet: 0,
    gamePhase: 'pre-flop',
    players: [],
    turnDeadline: 0 
  });
  const [turnTimeLeft, setTurnTimeLeft] = useState(0);
  const [raiseAmount, setRaiseAmount] = useState(0);

  const playerNameRef = useRef(playerName);
  const chatEndRef = useRef(null);

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Calculate current hand rank
  useEffect(() => {
      if (hand.length > 0) {
          const result = evaluateHand(hand, gameState.communityCards);
          if (result) {
              setMyHandRank(result.typeName);
          } else {
              setMyHandRank('');
          }
      } else {
          setMyHandRank('');
      }
  }, [hand, gameState.communityCards]);

  useEffect(() => {
    let timerInterval;
    if (gameState.turnDeadline > 0 && gameStarted) {
      timerInterval = setInterval(() => {
        const remaining = Math.max(0, Math.ceil((gameState.turnDeadline - Date.now()) / 1000));
        setTurnTimeLeft(remaining);
      }, 1000);
    } else {
      setTurnTimeLeft(0);
    }

    return () => clearInterval(timerInterval);
  }, [gameState.turnDeadline, gameStarted]);

  useEffect(() => {
    socket.on('connect', () => {
      setIsConnected(true);
      setMessages((prevMessages) => [...prevMessages, { type: 'system', text: 'Connected to server.' }]);
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
      setMessages((prevMessages) => [...prevMessages, { type: 'system', text: 'Disconnected from server.' }]);
      setHasJoinedGame(false);
      setPlayers([]);
      setHand([]);
      setGameStarted(false);
      setIsAdmin(false);
    });

    socket.on('joinedGame', (response) => {
      if (response.success) {
        setHasJoinedGame(true);
        setIsAdmin(response.player.isAdmin);
        setMessages((prevMessages) => [...prevMessages, { type: 'system', text: response.message }]);
      } else {
        alert(response.message);
      }
    });

    socket.on('chat message', (msg) => {
      setMessages((prevMessages) => [...prevMessages, { type: 'received', sender: msg.sender, text: msg.text }]);
    });

    socket.on('playerListUpdate', (updatedPlayers) => {
      setPlayers(updatedPlayers);
      const currentPlayer = updatedPlayers.find(p => p.id === socket.id);
      if (currentPlayer) {
        setIsAdmin(currentPlayer.isAdmin);
      }
    });

    socket.on('gameStarting', (data) => {
        setCountdownMessage('Game Starting in...');
        setTimeLeft(data.countdown);
    });

    socket.on('gameStarted', (data) => {
      setGameStarted(true);
      setHand(data.hand);
      setHandResult(null);
      setTimeLeft(0);
      setMessages((prevMessages) => [...prevMessages, { type: 'system', text: 'Game has started! Check your hand.' }]);
    });

    socket.on('handResult', (result) => {
      setHandResult(result);
    });

    socket.on('gameEnded', () => {
      setGameStarted(false);
      setHand([]);
      setHandResult(null);
      setGameState(prev => ({ ...prev, pot: 0, currentBet: 0, communityCards: [] }));
      setMessages((prevMessages) => [...prevMessages, { type: 'system', text: 'Game Ended. Returning to lobby.' }]);
      
      setCountdownMessage('Next Hand Starting in...');
      setTimeLeft(10);
      const timer = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    });

    socket.on('gameStopped', () => {
      setGameStarted(false);
      setHand([]);
      setHandResult(null);
      setGameState(prev => ({ ...prev, pot: 0, currentBet: 0, communityCards: [] }));
      setTimeLeft(0);
      setMessages((prevMessages) => [...prevMessages, { type: 'system', text: 'Game Stopped by Admin.' }]);
    });

    socket.on('gameStateUpdate', (newState) => {
      setGameState(newState);
      if (newState.players) {
          setPlayers(newState.players);
      }
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('joinedGame');
      socket.off('chat message');
      socket.off('playerListUpdate');
      socket.off('gameStarting');
      socket.off('gameStarted');
      socket.off('handResult');
      socket.off('gameEnded');
      socket.off('gameStopped');
      socket.off('gameStateUpdate');
    };
  }, []);

  const handleJoinGame = () => {
    if (playerName.trim()) {
      socket.emit('joinGame', playerName);
    } else {
      alert('Please enter a player name.');
    }
  };

  const handleStartGame = () => {
    socket.emit('startGame');
  };

  const handleStopGame = () => {
    if (window.confirm("Are you sure you want to stop the game? This will refund all active bets to players.")) {
        socket.emit('stopGame');
    }
  };

  const handleSitDown = (index) => {
      socket.emit('sitDown', index);
  };
  
  const handleStandUp = () => {
      socket.emit('standUp');
  };

  const handleUpdateChips = (targetId, currentChips) => {
      const newAmountStr = prompt("Enter new chip amount:", currentChips);
      if (newAmountStr !== null) {
          const newAmount = parseInt(newAmountStr);
          if (!isNaN(newAmount) && newAmount >= 0) {
              socket.emit('updatePlayerChips', { targetId, newAmount });
          } else {
              alert("Invalid chip amount.");
          }
      }
  };

  const sendMessage = () => {
    if (message.trim()) {
      socket.emit('chat message', message);
      setMessage('');
    }
  };

  const handleAction = (action) => {
    let amount = 0;
    if (action === 'raise') {
      amount = raiseAmount;
      if (amount <= 0) {
        alert('Please enter a valid raise amount.');
        return;
      }
    }
    socket.emit('playerAction', { action, amount });
  };

  const isMyTurn = () => {
    const myPlayer = gameState.players.find(p => p.id === socket.id);
    return gameStarted && myPlayer && myPlayer.isTurn;
  };

  const getMyPlayerState = () => {
    return gameState.players.find(p => p.id === socket.id);
  };
  
  const isSeated = () => {
      const me = players.find(p => p.id === socket.id);
      return me && me.seatIndex !== -1;
  };

  const isWinningCard = (card) => {
      if (!handResult || !handResult.hand || !handResult.hand.originalCards) return false;
      return handResult.hand.originalCards.some(wc => wc.rank === card.rank && wc.suit === card.suit);
  };

  // Re-map for 9 seats
  const seats = Array.from({ length: 9 }).map((_, i) => i);

  // Calculate rotation offset so "My Seat" is always at visual index 0 (Bottom Center)
  const mySeatIndex = players.find(p => p.id === socket.id)?.seatIndex;
  const offset = (mySeatIndex !== undefined && mySeatIndex !== -1) ? mySeatIndex : 0;

  return (
    <div className="App">
      {!hasJoinedGame ? (
        <div className="join-game-container">
            <div className="home-card">
                <div className="home-title">
                    <h1>♠️ Poker Night ♥️</h1>
                    <p>Enter your name to join the table</p>
                </div>
                <div className="join-game">
                  <input
                    type="text"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Your Name"
                    onKeyPress={(e) => {
                      if (e.key === 'Enter') {
                        handleJoinGame();
                      }
                    }}
                  />
                  <button onClick={handleJoinGame}>Enter Room</button>
                </div>
            </div>
        </div>
      ) : (
        <div className="main-interface">
            <div className="poker-table-container">
                {timeLeft > 0 && (
                    <div className="table-notification">
                        <h2>{countdownMessage}</h2>
                        <div className="countdown-small">{timeLeft}</div>
                    </div>
                )}

                <div className="poker-table">
                    <div className="table-felt"></div>
                    <div className="community-area">
                        {handResult ? (
                            <div className="hand-result-display">
                                <div className="winner-text">Winner: {handResult.winner}</div>
                                <div className="win-amount">+{handResult.amount}</div>
                                {handResult.hand && <div className="hand-name">{handResult.hand.typeName}</div>}
                            </div>
                        ) : (
                            <div className="pot-display">Pot: {gameState.pot}</div>
                        )}
                        
                        <div className="board-cards">
                            {gameState.communityCards.map((card, index) => (
                                <span key={index} className={`card ${card.suit} ${isWinningCard(card) ? 'winning-card' : ''}`}>
                                {rankMap[card.rank] || card.rank}{suitMap[card.suit]}
                                </span>
                            ))}
                        </div>
                    </div>

                    {seats.map((seatIndex) => {
                        const player = players.find(p => p.seatIndex === seatIndex);
                        const isMe = player && player.id === socket.id;
                        
                        // Calculate visual position (0 is bottom center)
                        const visualIndex = (seatIndex - offset + 9) % 9;

                        return (
                            <div key={seatIndex} className={`seat seat-${visualIndex} ${player ? 'occupied' : 'empty'} ${isMe ? 'my-seat' : ''} ${player?.isTurn ? 'active-turn' : ''}`}>
                                {player ? (
                                    <>
                                        <div className="player-avatar">
                                            <UserIcon />
                                            {player.isAdmin && <span className="admin-badge">★</span>}
                                        </div>
                                        <div className="player-details">
                                            <div className="name">{player.name}</div>
                                            <div className="chips">{player.chips}</div>
                                            {player.currentRoundBet > 0 && <div className="bet-badge">Bet: {player.currentRoundBet}</div>}
                                            {player.isFolded && <div className="status-badge folded">FOLD</div>}
                                            {player.isAllIn && <div className="status-badge all-in">ALL-IN</div>}
                                            {isAdmin && !gameStarted && (
                                                <button className="edit-chips-small" onClick={() => handleUpdateChips(player.id, player.chips)}>✎</button>
                                            )}
                                        </div>
                                        
                                        {/* Render Cards */}
                                        {((isMe && hand.length > 0) || (player.hand && player.hand.length > 0)) && (
                                            <div className="seat-cards">
                                                {(isMe ? hand : player.hand).map((card, index) => (
                                                    <span key={index} className={`card small-card ${card.suit} ${isWinningCard(card) ? 'winning-card' : ''}`} style={{ animationDelay: `${index * 0.1}s` }}>
                                                        {rankMap[card.rank] || card.rank}{suitMap[card.suit]}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                        
                                        {/* My Hand Strength Display */}
                                        {isMe && myHandRank && (
                                            <div className="my-hand-rank">{myHandRank}</div>
                                        )}
                                        
                                        {player.isTurn && <div className="turn-timer-bar" style={{ width: `${(turnTimeLeft/20)*100}%` }}></div>}
                                    </>
                                ) : (
                                    <button className="sit-btn" onClick={() => handleSitDown(seatIndex)} disabled={gameStarted}>
                                        Sit
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Controls Bar */}
            {isMyTurn() && (
                <div className="controls-bar">
                    <button className="action-btn fold" onClick={() => handleAction('fold')}>Fold</button>
                    {gameState.currentBet <= getMyPlayerState().currentRoundBet ? (
                      <button className="action-btn check" onClick={() => handleAction('check')}>Check</button>
                    ) : (
                      <button className="action-btn call" onClick={() => handleAction('call')}>Call {gameState.currentBet - getMyPlayerState().currentRoundBet}</button>
                    )}
                    <div className="raise-container">
                        <input 
                            type="number" 
                            value={raiseAmount} 
                            onChange={(e) => setRaiseAmount(parseInt(e.target.value) || 0)}
                            placeholder={gameState.currentBet + gameState.lastAggressiveBet}
                            min={gameState.currentBet + gameState.lastAggressiveBet}
                        />
                        <button className="action-btn raise" onClick={() => handleAction('raise')}>Raise</button>
                    </div>
                </div>
            )}
            
            {/* Admin Controls */}
            {isAdmin && (
                <div className="admin-overlay-controls">
                    {!gameStarted && timeLeft === 0 ? (
                         <button className="start-game-btn-small" onClick={handleStartGame}>Start Game</button>
                    ) : (
                         <button className="stop-game-btn-small" onClick={handleStopGame}>Stop Game</button>
                    )}
                </div>
            )}
            
            {isSeated() && !gameStarted && (
                 <button className="stand-btn-fixed" onClick={handleStandUp}>Stand Up</button>
            )}

            {/* Spectator List */}
            {players.filter(p => p.seatIndex === -1).length > 0 && (
                <div className="spectator-list">
                    <h3>Lobby ({players.filter(p => p.seatIndex === -1).length})</h3>
                    {players.filter(p => p.seatIndex === -1).map(p => (
                        <div key={p.id} className={`spectator-item ${p.id === socket.id ? 'is-me' : ''}`}>
                            <div className="icon"><UserIcon /></div>
                            <span>{p.name}</span>
                        </div>
                    ))}
                </div>
            )}

            {/* Chat Sidebar */}
            <div className="chat-sidebar">
                <div className="chat-box">
                    {messages.map((msg, index) => {
                        const isMe = msg.sender === playerName;
                        let msgClass = 'other-message';
                        if (msg.type === 'system') msgClass = 'system-message';
                        else if (isMe) msgClass = 'my-message';

                        return (
                        <div key={index} className={`message-bubble ${msgClass}`}>
                            {msg.type !== 'system' && <span className="message-sender">{msg.sender}</span>}
                            <span className="message-text">{msg.text}</span>
                        </div>
                        );
                    })}
                    <div ref={chatEndRef} />
                </div>
                <div className="message-input">
                    <input
                        type="text"
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        onKeyPress={(e) => {
                        if (e.key === 'Enter') {
                            sendMessage();
                        }
                        }}
                        placeholder="Chat..."
                    />
                    <button onClick={sendMessage}>→</button>
                </div>
            </div>
        </div>
      )}
    </div>
  );
}

export default App;