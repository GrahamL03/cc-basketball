import {getStore} from '@netlify/blobs';
import {createGameHandler} from '../../server/game-api.mjs';

// Site-wide storage survives deploys. Strong reads are required for live grading.
export default async function handler(request){
  const storage=getStore({name:'cc-basketball-v1',consistency:'strong'});
  return createGameHandler(storage,process.env)(request);
}
