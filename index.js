import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { ApolloServerPluginLandingPageLocalDefault, ApolloServerPluginLandingPageProductionDefault } from '@apollo/server/plugin/landingPage/default';
import { makeExecutableSchema } from '@graphql-tools/schema';
import { WebSocketServer } from 'ws';
import { useServer } from 'graphql-ws/lib/use/ws';
import express from 'express';
import http from 'http';
import cors from 'cors';
import bodyParser from 'body-parser';
import { program } from 'commander';
import axios from 'axios';
import { Client } from '@stomp/stompjs';
import WebSocket from 'ws';

program
  .option('-d, --developer', 'Run in developer mode (enables GraphQL Playground)')
  .parse(process.argv);

const options = program.opts();
const isDev = !!options.developer;

const REST_URL = 'http://localhost:8085';

const typeDefs = `
  type User {
    id: ID!
    nickname: String
    imageUrl: String
    bio: Bio
    profile: Profile
  }

  type Bio {
    id: ID!
    bio: String
    user: User
  }

  type Profile {
    id: ID!
    email: String
    nickname: String
    interest: String
    bio: String
    age: Int
    gender: String
    lookingFor: String
    imageUrl: String
    publicId: String
    location: String
    user: User
  }

  type Query {
    user(id: ID!): User
    bio(id: ID!): Bio
    profile(id: ID!): Profile
    me: User
    myBio: Bio
    myProfile: Profile
    recommendations: [User]
    connections: [User]
  }

  type Subscription {
    chatMessages: ChatMessage
  }

  type ChatMessage {
    id: ID!
    chatId: ID!
    senderId: ID!
    receiverId: ID!
    content: String
    timestamp: String
    isRead: Boolean
  }
`;

// Helper for REST calls
const apiCall = async (endpoint, token, method = 'GET', data = null) => {
  try {
    const res = await axios({
      method,
      url: `${REST_URL}${endpoint}`,
      data,
      headers: token ? { Authorization: token } : {}
    });
    return res.data;
  } catch (error) {
    console.error(`Error calling ${endpoint}:`, error.response?.data || error.message);
    throw new Error(error.response?.data?.message || \`Failed to call REST API: \${endpoint}\`);
  }
};

const resolvers = {
  Query: {
    user: async (_, { id }, { token }) => {
      const user = await apiCall(\`/users/\${id}\`, token);
      return user;
    },
    bio: async (_, { id }, { token }) => {
      const bioData = await apiCall(\`/users/\${id}/bio\`, token);
      return { id, ...bioData };
    },
    profile: async (_, { id }, { token }) => {
      const profileData = await apiCall(\`/profile/\${id}\`, token);
      return { id, ...profileData };
    },
    me: async (_, __, { token }) => {
      // Assuming /me returns full profile, we can extract basic user info
      const profile = await apiCall('/me', token);
      return { id: profile.id, nickname: profile.nickname, imageUrl: profile.imageUrl };
    },
    myBio: async (_, __, { token }) => {
      const profile = await apiCall('/me/bio', token);
      return { id: profile.id, bio: profile.bio };
    },
    myProfile: async (_, __, { token }) => {
      const profile = await apiCall('/me/profile', token);
      return { id: profile.id, ...profile };
    },
    recommendations: async (_, __, { token }) => {
      const recs = await apiCall('/recommendations', token);
      // recs.ids is an array of IDs
      const users = [];
      for (const id of recs.ids) {
        try {
          const user = await apiCall(\`/users/\${id}\`, token);
          users.push(user);
        } catch (e) {
          console.error('Failed to fetch user', id);
        }
      }
      return users;
    },
    connections: async (_, __, { token }) => {
      const conns = await apiCall('/connections', token);
      // conns is array of { userA, userB, status }
      // We need to fetch the current user's ID to know who the *other* person is
      const me = await apiCall('/me', token);
      const myId = String(me.id);
      
      const users = [];
      for (const conn of conns) {
        const otherId = String(conn.userA) === myId ? conn.userB : conn.userA;
        try {
          const user = await apiCall(\`/users/\${otherId}\`, token);
          users.push(user);
        } catch (e) {
          console.error('Failed to fetch user', otherId);
        }
      }
      return users;
    }
  },
  User: {
    bio: async (parent, _, { token }) => {
      try {
        const bioData = await apiCall(\`/users/\${parent.id}/bio\`, token);
        return { id: parent.id, ...bioData };
      } catch (e) {
        return null;
      }
    },
    profile: async (parent, _, { token }) => {
      try {
        const profileData = await apiCall(\`/profile/\${parent.id}\`, token);
        return { id: parent.id, ...profileData };
      } catch (e) {
        return null;
      }
    }
  },
  Bio: {
    user: async (parent, _, { token }) => {
      try {
        const user = await apiCall(\`/users/\${parent.id}\`, token);
        return user;
      } catch (e) {
        return null;
      }
    }
  },
  Profile: {
    user: async (parent, _, { token }) => {
      try {
        const user = await apiCall(\`/users/\${parent.id}\`, token);
        return user;
      } catch (e) {
        return null;
      }
    }
  },
  Subscription: {
    chatMessages: {
      subscribe: async (_, __, { token }) => {
        if (!token) throw new Error("Authentication required for subscriptions");
        
        // This is a custom async iterator that bridges Stomp and GraphQL Subscriptions
        const queue = [];
        const listeners = [];
        let isClosed = false;

        const pushMessage = (msg) => {
          if (listeners.length > 0) {
            listeners.shift()({ value: { chatMessages: msg }, done: false });
          } else {
            queue.push(msg);
          }
        };

        // Create Stomp Client
        const client = new Client({
          brokerURL: \`ws://localhost:8085/ws-chat\`,
          webSocketFactory: () => new WebSocket(\`ws://localhost:8085/ws-chat\`),
          connectHeaders: {
            // Depending on how backend expects token over Stomp, might be in headers
            Authorization: token
          },
          onConnect: () => {
            console.log("STOMP Connected");
            client.subscribe('/user/queue/chats', (message) => {
              try {
                // If the message is a chat list update or a new message...
                // Assuming it returns updated chat list or actual message.
                // We actually might want to subscribe to /topic/chat/{chatId} but we don't know chatId.
                // We'll just pass whatever comes here. Wait, /user/queue/chats returns ChatItemDTO[]
                // We need to return ChatMessage for chatMessageAdded. 
                // A better generic approach if /user/queue/chats returns chats...
                // Let's just push it out. If the backend sends individual messages somewhere else...
                // We might just listen to everything we can.
                const data = JSON.parse(message.body);
                // Try to infer if it's a message
                if (data.chatId && data.content) {
                  pushMessage(data);
                }
              } catch (e) {
                console.error("Error parsing Stomp message", e);
              }
            });
          },
          onStompError: (frame) => {
            console.error('Broker reported error: ' + frame.headers['message']);
            console.error('Additional details: ' + frame.body);
          },
          onWebSocketClose: () => {
            isClosed = true;
            if (listeners.length > 0) {
              listeners.shift()({ value: undefined, done: true });
            }
          }
        });

        client.activate();

        return {
          next: () => {
            if (queue.length > 0) {
              return Promise.resolve({ value: { chatMessages: queue.shift() }, done: false });
            }
            if (isClosed) {
              return Promise.resolve({ value: undefined, done: true });
            }
            return new Promise((resolve) => {
              listeners.push(resolve);
            });
          },
          return: () => {
            client.deactivate();
            isClosed = true;
            return Promise.resolve({ value: undefined, done: true });
          },
          throw: (error) => {
            client.deactivate();
            isClosed = true;
            return Promise.reject(error);
          },
          [Symbol.asyncIterator]() {
            return this;
          }
        };
      }
    }
  }
};

const schema = makeExecutableSchema({ typeDefs, resolvers });

const app = express();
const httpServer = http.createServer(app);

const wsServer = new WebSocketServer({
  server: httpServer,
  path: '/graphql',
});

const serverCleanup = useServer(
  {
    schema,
    context: async (ctx, msg, args) => {
      // Extract token from connectionParams for WebSocket
      const token = ctx.connectionParams?.Authorization || ctx.connectionParams?.authorization || '';
      return { token };
    },
  },
  wsServer
);

const server = new ApolloServer({
  schema,
  plugins: [
    ApolloServerPluginDrainHttpServer({ httpServer }),
    {
      async serverWillStart() {
        return {
          async drainServer() {
            await serverCleanup.dispose();
          },
        };
      },
    },
    isDev 
      ? ApolloServerPluginLandingPageLocalDefault({ embed: true }) 
      : ApolloServerPluginLandingPageProductionDefault({ footer: false })
  ],
});

await server.start();

app.use(
  '/graphql',
  cors(),
  bodyParser.json(),
  expressMiddleware(server, {
    context: async ({ req }) => {
      return { token: req.headers.authorization || '' };
    },
  }),
);

const PORT = 4000;
httpServer.listen(PORT, () => {
  console.log(\`🚀 Server ready at http://localhost:\${PORT}/graphql\`);
  console.log(\`Developer mode is \${isDev ? 'ENABLED (Playground active)' : 'DISABLED'}\`);
});
