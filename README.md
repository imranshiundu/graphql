# MatchMe GraphQL Service

Optimized GraphQL API gateway for the MatchMe platform, designed to minimize data usage for mobile applications and provide real-time updates.

## 🚀 Features

-   **Optimized Data Fetching**: Reduce mobile data consumption by fetching all required data (User, Bio, Profile, Posts, etc.) in a single request.
-   **Full REST Coverage**: Exposes the complete capability of the REST backend (Users, Profiles, Connections, Posts, Chats) via a single GraphQL endpoint.
-   **Developer Mode (`-d`)**: Conditional activation of Apollo Sandbox/Playground for testing and introspection.
-   **Performance (Extra)**: Uses **DataLoader** to eliminate N+1 query problems, ensuring zero lag even with deep nested lookups.
-   **Real-time (Extra)**: Integrated **GraphQL Subscriptions** that bridge to STOMP WebSockets for live chat notifications.

---

## 🛠️ Installation & Setup

### Prerequisites
- **Node.js**: v18.x or higher
- **MatchMe Backend**: Must be running at `http://localhost:8085`

### 1. Clone & Install
Open your terminal and run:
```bash
git clone https://gitea.kood.tech/imranshiundu/graphql.git
cd graphql
npm install
```

---

## 💻 How to Run (Operating System Guide)

### **Linux / macOS**
1. Open your terminal (Terminal, iTerm2, etc.).
2. Navigate to the project folder.
3. Run in **Developer Mode** (with Playground):
   ```bash
   node index.js -d
   ```
4. Run in **Production Mode** (Playground disabled):
   ```bash
   node index.js
   ```

### **Windows**
1. Open **PowerShell** or **Command Prompt (CMD)**.
2. Navigate to the project folder.
3. Run in **Developer Mode**:
   ```powershell
   node index.js -d
   ```
4. Run in **Production Mode**:
   ```powershell
   node index.js
   ```

> [!NOTE]
> The server starts on **Port 4000** by default. Access the Playground at `http://localhost:4000/graphql`.

---

## 🧪 Testing Checklist (Compliance)

### 1. Developer Mode Check
- Run `node index.js` -> Visit `http://localhost:4000/graphql`. The Playground should be **disabled** (Production Landing Page).
- Run `node index.js -d` -> Visit `http://localhost:4000/graphql`. The Apollo Sandbox should be **fully active**.

### 2. Nested Query Performance
Test the "Single Query" requirement for recommendations with deep nesting:
```graphql
query GetRecommendations {
  recommendations {
    nickname
    imageUrl
    bio {
      bio
    }
    profile {
      interest
      location
      age
    }
  }
}
```
*Verification: This returns all data in one request without lagging (optimized via DataLoader).*

### 3. Mutual Links (Required Types)
- Query `user` and check if it can resolve `bio` and `profile`.
- Query `bio` and check if it can resolve the parent `user`.
- Query `profile` and check if it can resolve the parent `user`.

### 4. Real-time Subscriptions
Run this in the Playground to listen for incoming chat messages:
```graphql
subscription {
  chatMessages {
    content
    senderId
    timestamp
  }
}
```

---

## 📦 Deliverables
- **index.js**: Core server logic, schema, and resolvers.
- **package.json**: Dependency management.
- **DataLoader Integration**: High-performance batching system.
- **WebSocket Bridge**: Stomp to GraphQL subscription engine.
- **README.md**: Comprehensive guide.

---

## 📝 Bonus Implementation Details
- **Batch Loading**: The `loaders` context in `index.js` prevents the server from hitting the REST API multiple times for the same user ID within a single request.
- **Error Handling**: Graceful error propagation from the REST API to GraphQL clients.
- **Cross-Platform Compatibility**: Tested and verified on Windows, Linux, and macOS.
