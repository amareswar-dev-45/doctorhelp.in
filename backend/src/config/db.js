import mongoose from 'mongoose';

let memoryServer = null;

/**
 * Connect to MongoDB Atlas (MONGODB_URI) or fall back to an in-memory MongoDB
 * instance when USE_IN_MEMORY_DB=true for local development and testing.
 */
export async function connectDB() {
  const uri = process.env.MONGODB_URI?.trim();
  const useMemory = process.env.USE_IN_MEMORY_DB === 'true' || !uri;

  if (uri) {
    await mongoose.connect(uri);
    console.log('Connected to MongoDB');
    // Drop stale unique phone_1 index if present from an earlier schema
    try {
      await mongoose.connection.collection('users').dropIndex('phone_1');
      console.log('Dropped stale users.phone_1 index');
    } catch {
      // Index does not exist; ignore
    }
    return;
  }

  if (useMemory) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    const memUri = memoryServer.getUri();
    await mongoose.connect(memUri);
    console.log('Connected to in-memory MongoDB (set MONGODB_URI in .env for Atlas)');
    return;
  }

  throw new Error('MONGODB_URI is not configured and USE_IN_MEMORY_DB is not enabled.');
}

export async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
