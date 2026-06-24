import { Client, Storage, Functions, Account, Databases } from 'react-native-appwrite';
import { appwriteConfig } from '../config/env';

// Single shared Appwrite client for the app.
export const client = new Client()
  .setEndpoint(appwriteConfig.endpoint)
  .setProject(appwriteConfig.projectId);

export const storage = new Storage(client);
export const functions = new Functions(client);
export const account = new Account(client);
export const databases = new Databases(client);
