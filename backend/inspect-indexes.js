
require('dotenv').config();
const mongoose = require('mongoose');

async function inspectIndexes() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const collections = [
      'users',
      'sponsorplacementsequences'
    ];

    for (const collectionName of collections) {
      console.log(`\n========== ${collectionName} ==========`);

      const indexes = await mongoose.connection.db
        .collection(collectionName)
        .listIndexes()
        .toArray();

      for (const index of indexes) {
        console.log('\nINDEX:', index.name);
        console.log(JSON.stringify(index, null, 2));
      }
    }

  } catch (error) {
    console.error('Index inspection failed:', error.message);
  } finally {
    await mongoose.disconnect();
  }
}

inspectIndexes();
