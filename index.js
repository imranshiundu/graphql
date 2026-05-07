import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import express from 'express';
import http from 'http';
import cors from 'cors';
import bodyParser from 'body-parser';

const typeDefs = \`
  type User { id: ID!, nickname: String, imageUrl: String, bio: Bio, profile: Profile }
  type Bio { id: ID!, bio: String, user: User }
  type Profile { id: ID!, email: String, nickname: String, interest: String, bio: String, age: Int, gender: String, lookingFor: String, imageUrl: String, publicId: String, location: String, user: User }
  type Query { user(id: ID!): User, bio(id: ID!): Bio, profile(id: ID!): Profile, me: User, myBio: Bio, myProfile: Profile, recommendations: [User], connections: [User] }
\`;
const resolvers = { Query: { me: () => null } };

const app = express();
const httpServer = http.createServer(app);
const server = new ApolloServer({ typeDefs, resolvers, plugins: [ApolloServerPluginDrainHttpServer({ httpServer })] });
await server.start();
app.use('/graphql', cors(), bodyParser.json(), expressMiddleware(server));
httpServer.listen(4000, () => { console.log('Server ready at http://localhost:4000/graphql'); });
