# 🃏 Vibe Poker

A real-time, multi-player Texas Hold'em poker platform built for local networks. No internet required, no trackers—just pure vibes and big blinds. Designed for LAN parties and local meetups where you want a smooth, modern poker experience on your own hardware.

<p align="center">
  <img src="./assets/screenshot_lobby.png" alt="Lobby Screen" width="250">
  <img src="./assets/screenshot_game.png" alt="Game Screen" width="250">
  <img src="./assets/screenshot_showdown.png" alt="Showdown Screen" width="250">
</p>

## ✨ Features

-   **LAN-First Gameplay:** Zero internet dependency. Host locally, play instantly with anyone on your Wi-Fi.
-   **Real-Time Action:** Powered by Socket.io for instant updates, smooth betting, and card dealing.
-   **Atmospheric UI:** "Vibe-coded" dark aesthetic with immersive table visuals and responsive animations.
-   **Dynamic Lobby:**
    -   Spectator mode for players waiting to sit.
    -   Admin controls for game management (Start/Stop, Chip Updates).
    -   9-seat table support.
-   **Game Logic:** Complete Texas Hold'em rules engine (Pre-flop, Flop, Turn, River, Showdown) with side-pot calculation support (future roadmap).

## 🛠️ Tech Stack

-   **Frontend:** React (Vite), CSS3
-   **Backend:** Node.js, Express, Socket.io
-   **Communication:** WebSockets for bidirectional real-time events.

## 🚀 Getting Started

### Prerequisites

-   [Node.js](https://nodejs.org/) (v14+ recommended)
-   npm (comes with Node.js)

### Installation

1.  **Clone the repository:**
    ```bash
    git clone https://github.com/your-username/vibe-poker.git
    cd vibe-poker
    ```

2.  **Install dependencies (Root):**
    This project uses a split structure for client and server. You can install dependencies for both from the root if you set up workspaces, but traditionally:

    *Server:*
    ```bash
    cd server
    npm install
    ```

    *Client:*
    ```bash
    cd ../client
    npm install
    ```

### 🏃 Running the Game

You need to run both the backend server and the frontend client.

1.  **Start the Server:**
    Navigate to the `server` directory and start the Node backend.
    ```bash
    cd server
    node index.js
    ```
    *The server will typically run on port `3001`.*

2.  **Start the Client:**
    Open a new terminal, navigate to the `client` directory, and start the Vite dev server.
    ```bash
    cd client
    npm run dev
    ```
    *The client usually runs on `http://localhost:5173`.*

3.  **Connecting other players:**
    -   Find your computer's local IP address (e.g., `192.168.1.x`).
    -   Other devices on the same Wi-Fi can access the game by navigating to `http://<YOUR_LOCAL_IP>:5173` (if running dev) or serving the built files.

### 📦 Production Build (Optional)

To run in a more stable "production-like" mode locally:

1.  Build the client:
    ```bash
    cd client
    npm run build
    ```
2.  Serve the `client/dist` folder using a static file server or integrate it into the Express backend (requires code adjustment to serve static files).

## 🎮 How to Play

1.  **Join:** Enter your name on the landing screen.
2.  **Sit:** Click an empty seat to join the table.
3.  **Wait:** The Admin (first player) starts the game.
4.  **Play:** Use the action bar to Fold, Check, Call, or Raise when it's your turn.

## 🤝 Contributing

Contributions are welcome! Whether it's fixing bugs, improving the "vibe," or adding new features like Omaha support.

1.  Fork the Project
2.  Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3.  Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4.  Push to the Branch (`git push origin feature/AmazingFeature`)
5.  Open a Pull Request

## 📄 License

Distributed under the Apache License 2.0. See `LICENSE` for more information.

---

*Built with ❤️ by Kevin*
