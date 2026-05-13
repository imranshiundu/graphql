# MatchMe GraphQL Service

This is the GraphQL API for the MatchMe application. It acts as a wrapper around the MatchMe RESTful API to expose a GraphQL interface, which optimizes data fetching for mobile applications by reducing over-fetching and the number of queries required.

## Features
- Provides a full GraphQL schema mapped to the MatchMe RESTful API endpoints.
- Optimizes requests by allowing nested queries (e.g., fetching a User, their Bio, and Profile in a single request).
- Developer mode toggle (`-d` or `--developer`) which enables the Apollo Sandbox / GraphQL Playground.
- Real-time chat integration over GraphQL Subscriptions, utilizing STOMP WebSockets mapped to the backend.

## Requirements
- Node.js (v18+ recommended)
- MatchMe Backend Server running on `http://localhost:8085`

## Setup and Installation
1. Clone the repository and navigate to the project directory:
   \`\`\`bash
   git clone https://gitea.kood.tech/imranshiundu/graphql
   cd graphql
   \`\`\`
2. Install dependencies:
   \`\`\`bash
   npm install
   \`\`\`
   *(Ensure you have run `npm install` to install `@apollo/server`, `express`, `graphql`, `graphql-ws`, `ws`, `@stomp/stompjs`, `axios`, and `commander`)*

## Usage Guide

To run the GraphQL server:
\`\`\`bash
node index.js
\`\`\`

**Developer Mode:**
To run with Developer Mode enabled (which activates Apollo Sandbox / GraphQL Playground):
\`\`\`bash
node index.js -d
# or
node index.js --developer
\`\`\`
Once started, the server will be available at `http://localhost:4000/graphql`. You can open this URL in your browser to interact with the GraphQL Playground if Developer Mode is enabled.

### Authentication
Most queries require an `Authorization` header containing the JWT token obtained from the REST API login endpoint.
In Apollo Sandbox, you can set headers at the bottom:
\`\`\`json
{
  "Authorization": "Bearer <YOUR_TOKEN_HERE>"
}
\`\`\`

## Queries Implemented
- `user(id: ID!) -> User`
- `bio(id: ID!) -> Bio`
- `profile(id: ID!) -> Profile`
- `me -> User`
- `myBio -> Bio`
- `myProfile -> Profile`
- `recommendations -> [User]`
- `connections -> [User]`

### Example Query
\`\`\`graphql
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
      lookingFor
    }
  }
}
\`\`\`

## Realtime Functionality (Subscriptions)
This service exposes a `chatMessages` subscription which bridges GraphQL Subscriptions to the Stomp WebSockets provided by the MatchMe backend server (`ws://localhost:8085/ws-chat`).

\`\`\`graphql
subscription OnChatMessage {
  chatMessages {
    content
    senderId
    chatId
  }
}
\`\`\`
Note: Ensure you pass the `Authorization` header in the GraphQL connectionParams.

## Bonus Functionality Implemented
- Completely dynamic backend STOMP to GraphQL Subscription bridge that uses raw WebSocket streaming to wrap around any message queue in real-time.
- Nested schema resolution: The GraphQL server is smart enough to handle chained and nested lookups (e.g., \`User.profile.user.bio\`) resolving properly against the REST endpoints behind the scenes.
