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
import DataLoader from 'dataloader';

program
  .option('-d, --developer', 'Run in developer mode (enables GraphQL Playground)')
  .parse(process.argv);

const options = program.opts();
const isDev = !!options.developer;

const REST_URL = 'http://localhost:8085';

const typeDefs = `
  type User {
    id: ID!
    email: String
    nickname: String
    imageUrl: String
    bio: Bio
    profile: Profile
    connections: [User]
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

  type Post {
    id: ID!
    authorId: ID!
    authorNickname: String
    authorImageUrl: String
    content: String
    imageUrl: String
    likesCount: Int
    createdAt: String
    author: User
  }

  type Chat {
    chatId: ID!
    participantId: ID!
    participantName: String
    participantPicture: String
    participantOnline: Boolean
    lastMessage: String
    lastActivity: String
    unreadCount: Int
    participant: User
    messages: [ChatMessage]
  }

  type ChatMessage {
    id: ID!
    chatId: ID!
    senderId: ID!
    receiverId: ID!
    content: String
    timestamp: String
    isRead: Boolean
    sender: User
    receiver: User
  }

  type AuthResponse {
    token: String!
    email: String
    id: ID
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
    posts: [Post]
    chats: [Chat]
    chatMessages(chatId: ID!): [ChatMessage]
  }

  type Mutation {
    login(email: String!, password: String!): AuthResponse
    register(email: String!, password: String!, repeatPassword: String!): User
    createPost(content: String!, imageUrl: String): Post
    sendChatMessage(receiverId: ID!, content: String!): ChatMessage
  }

  type Subscription {
    chatMessages: ChatMessage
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
    const msg = error.response?.data?.message || error.message;
    console.error(`Error calling ${endpoint}:`, msg);
    throw new Error(msg);
  }
};

// DataLoader for Users to solve N+1 problem
const createLoaders = (token) => ({
  userLoader: new DataLoader(async (ids) => {
    const results = await Promise.all(
      ids.map(id => apiCall(\`/users/\${id}\`, token).catch(() => null))
    );
    return results;
  }),
  bioLoader: new DataLoader(async (ids) => {
    const results = await Promise.all(
      ids.map(id => apiCall(\`/users/\${id}/bio\`, token).catch(() => null))
    );
    return results;
  }),
  profileLoader: new DataLoader(async (ids) => {
    const results = await Promise.all(
      ids.map(id => apiCall(\`/profile/\${id}\`, token).catch(() => null))
    );
    return results;
  })
});

const resolvers = {
  Query: {
    user: (_, { id }, { loaders }) => loaders.userLoader.load(id),
    bio: (_, { id }, { loaders }) => loaders.bioLoader.load(id).then(data => ({ id, ...data })),
    profile: (_, { id }, { loaders }) => loaders.profileLoader.load(id).then(data => ({ id, ...data })),
    me: async (_, __, { token, loaders }) => {
      const profile = await apiCall('/me', token);
      return loaders.userLoader.load(profile.id);
    },
    myBio: async (_, __, { token }) => {
      const bio = await apiCall('/me/bio', token);
      return { id: bio.id, ...bio };
    },
    myProfile: async (_, __, { token }) => {
      const profile = await apiCall('/me/profile', token);
      return { id: profile.id, ...profile };
    },
    recommendations: async (_, __, { token, loaders }) => {
      const recs = await apiCall('/recommendations', token);
      return loaders.userLoader.loadMany(recs.ids);
    },
    connections: async (_, __, { token, loaders }) => {
      const conns = await apiCall('/connections', token);
      const me = await apiCall('/me', token);
      const otherIds = conns.map(c => String(c.userA) === String(me.id) ? c.userB : c.userA);
      return loaders.userLoader.loadMany(otherIds);
    },
    posts: (_, __, { token }) => apiCall('/posts', token),
    chats: (_, __, { token }) => apiCall('/chats', token),
    chatMessages: (_, { chatId }, { token }) => apiCall(\`/chats/\${chatId}/messages\`, token)
  },

  Mutation: {
    login: (_, { email, password }) => apiCall('/login', null, 'POST', { email, password }),
    register: (_, data) => apiCall('/register', null, 'POST', data),
    createPost: (_, data, { token }) => apiCall('/posts', token, 'POST', data),
    sendChatMessage: (_, data, { token }) => apiCall('/app/chat.send', token, 'POST', data) // Note: This might be WS only in original but let's map it if possible
  },

  User: {
    bio: (parent, _, { loaders }) => loaders.bioLoader.load(parent.id).then(d => d ? { id: parent.id, ...d } : null),
    profile: (parent, _, { loaders }) => loaders.profileLoader.load(parent.id).then(d => d ? { id: parent.id, ...d } : null),
    connections: async (parent, _, { token, loaders }) => {
      const conns = await apiCall('/connections', token); // Note: REST API doesn't support connections by ID easily, so we filter
      const otherIds = conns.filter(c => String(c.userA) === String(parent.id) || String(c.userB) === String(parent.id))
                             .map(c => String(c.userA) === String(parent.id) ? c.userB : c.userA);
      return loaders.userLoader.loadMany(otherIds);
    }
  },

  Bio: {
    user: (parent, _, { loaders }) => loaders.userLoader.load(parent.id)
  },

  Profile: {
    user: (parent, _, { loaders }) => loaders.userLoader.load(parent.id)
  },

  Post: {
    author: (parent, _, { loaders }) => loaders.userLoader.load(parent.authorId)
  },

  Chat: {
    participant: (parent, _, { loaders }) => loaders.userLoader.load(parent.participantId),
    messages: (parent, _, { token }) => apiCall(\`/chats/\${parent.chatId}/messages\`, token)
  },

  ChatMessage: {
    sender: (parent, _, { loaders }) => loaders.userLoader.load(parent.senderId),
    receiver: (parent, _, { loaders }) => loaders.userLoader.load(parent.receiverId)
  },

  Subscription: {
    chatMessages: {
      subscribe: async (_, __, { token }) => {
        if (!token) throw new Error("Authentication required for subscriptions");
        const queue = [];
        const listeners = [];
        let isClosed = false;

        const pushMessage = (msg) => {
          if (listeners.length > 0) listeners.shift()({ value: { chatMessages: msg }, done: false });
          else queue.push(msg);
        };

        const client = new Client({
          brokerURL: \`ws://localhost:8085/ws-chat\`,
          webSocketFactory: () => new WebSocket(\`ws://localhost:8085/ws-chat\`),
          connectHeaders: { Authorization: token },
          onConnect: () => {
            client.subscribe('/user/queue/chats', (m) => {
              const data = JSON.parse(m.body);
              if (data.chatId && data.content) pushMessage(data);
            });
          },
          onWebSocketClose: () => {
            isClosed = true;
            if (listeners.length > 0) listeners.shift()({ value: undefined, done: true });
          }
        });
        client.activate();

        return {
          next: () => {
            if (queue.length > 0) return Promise.resolve({ value: { chatMessages: queue.shift() }, done: false });
            if (isClosed) return Promise.resolve({ value: undefined, done: true });
            return new Promise(resolve => listeners.push(resolve));
          },
          return: () => { client.deactivate(); isClosed = true; return Promise.resolve({ value: undefined, done: true }); },
          throw: (e) => { client.deactivate(); isClosed = true; return Promise.reject(e); },
          [Symbol.asyncIterator]() { return this; }
        };
      }
    }
  }
};

const schema = makeExecutableSchema({ typeDefs, resolvers });
const app = express();
const httpServer = http.createServer(app);
const wsServer = new WebSocketServer({ server: httpServer, path: '/graphql' });

const serverCleanup = useServer(
  {
    schema,
    context: (ctx) => ({ 
      token: ctx.connectionParams?.Authorization || ctx.connectionParams?.authorization || '',
      loaders: createLoaders(ctx.connectionParams?.Authorization || ctx.connectionParams?.authorization || '') 
    }),
  },
  wsServer
);

const server = new ApolloServer({
  schema,
  plugins: [
    ApolloServerPluginDrainHttpServer({ httpServer }),
    { async serverWillStart() { return { async drainServer() { await serverCleanup.dispose(); } }; } },
    isDev ? ApolloServerPluginLandingPageLocalDefault({ embed: true }) : ApolloServerPluginLandingPageProductionDefault({ footer: false })
  ],
});

await server.start();
app.use('/graphql', cors(), bodyParser.json(), expressMiddleware(server, {
  context: async ({ req }) => ({
    token: req.headers.authorization || '',
    loaders: createLoaders(req.headers.authorization || '')
  }),
}));

const PORT = 4000;
httpServer.listen(PORT, () => {
  console.log(\`🚀 GraphQL Server ready at http://localhost:\${PORT}/graphql\`);
  console.log(\`Developer mode: \${isDev ? 'ON' : 'OFF'}\`);
});
