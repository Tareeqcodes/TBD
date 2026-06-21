import { Client, Storage, Functions } from 'react-native-appwrite';
import { appwriteConfig } from '../config/env';

// Single shared Appwrite client for the app. Auth (step 2) will add Account here.
export const client = new Client()
  .setEndpoint(appwriteConfig.endpoint)
  .setProject(appwriteConfig.projectId);

export const storage = new Storage(client);
export const functions = new Functions(client);
