import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { ApolloServerPluginLandingPageLocalDefault, ApolloServerPluginLandingPageProductionDefault } from '@apollo/server/plugin/landingPage/default';
import { makeExecutableSchema } from '@graphql-tools/schema';
import express from 'express';
import http from 'http';
import cors from 'cors';
import bodyParser from 'body-parser';
import { program } from 'commander';
import axios from 'axios';

program.option('-d, --developer', 'Run in developer mode').parse(process.argv);
const options = program.opts();
const isDev = !!options.developer;
const REST_URL = 'http://localhost:8085';

const typeDefs = \`
  type User { id: ID!, nickname: String, imageUrl: String, bio: Bio, profile: Profile }
  type Bio { id: ID!, bio: String, user: User }
  type Profile { id: ID!, email: String, nickname: String, interest: String, bio: String, age: Int, gender: String, lookingFor: String, imageUrl: String, publicId: String, location: String, user: User }
  type Query { user(id: ID!): User, bio(id: ID!): Bio, profile(id: ID!): Profile, me: User, myBio: Bio, myProfile: Profile, recommendations: [User], connections: [User] }
\`;

const apiCall = async (endpoint, token, method = 'GET', data = null) => {
  const res = await axios({ method, url: \`\${REST_URL}\${endpoint}\`, data, headers: token ? { Authorization: token } : {} });
  return res.data;
};

const resolvers = { Query: { me: async (_, __, { token }) => apiCall('/me', token) } };
const schema = makeExecutableSchema({ typeDefs, resolvers });
const app = express();
const httpServer = http.createServer(app);
const server = new ApolloServer({
  schema,
  plugins: [ApolloServerPluginDrainHttpServer({ httpServer }), isDev ? ApolloServerPluginLandingPageLocalDefault({ embed: true }) : ApolloServerPluginLandingPageProductionDefault({ footer: false })]
});
await server.start();
app.use('/graphql', cors(), bodyParser.json(), expressMiddleware(server, { context: async ({ req }) => ({ token: req.headers.authorization || '' }) }));
httpServer.listen(4000, () => { console.log('Server ready at http://localhost:4000/graphql'); });
