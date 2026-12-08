export function usesNetlify(config){
  if(config.backend!=='netlify'||typeof location==='undefined')return false;
  if(!['http:','https:'].includes(location.protocol))return false;
  return !['localhost','127.0.0.1'].includes(location.hostname)||location.port==='8888';
}
// Shared Netlify backend, optional legacy Firebase support, and browser-local preview.
export class Store {
  constructor(config, game, onState, onStatus){
    this.config=config;this.game=game;this.gameKey=game.replaceAll('/','~');this.onState=onState;this.onStatus=onStatus;
    this.netlify=usesNetlify(config);this.demo=!this.netlify&&(!config.apiKey || !config.databaseURL);this.state={};this.lastSync=0;this.closed=false;
    this.key=`cc-basketball-v1:${game}`;
  }
  async request(url,options={}){
    const response=await fetch(url,{...options,signal:AbortSignal.timeout(8000)});
    let data;try{data=await response.json();}catch{throw new Error('Shared backend not found. Open the deployed Netlify site, not GitHub Pages or a downloaded file.');}
    if(!response.ok) throw new Error(data?.error?.message || (typeof data?.error==='string'?data.error:`Request failed (${response.status})`));
    return data;
  }
  async connect(email,password){
    if(this.demo){const role=['shots','quality','coach','media','viewer'].includes(email)?email:'demo';this.user={uid:'demo-'+role,role};}
    else if(this.netlify){
      if(!['shots','quality','coach','media','viewer'].includes(email))throw new Error('Choose your role.');
      this.user={uid:'netlify-'+email,role:email};
    }
    else {
      const auth=await this.request(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(this.config.apiKey)}`,{method:'POST',body:JSON.stringify({email,password,returnSecureToken:true}),headers:{'Content-Type':'application/json'}});
      this.token=auth.idToken;this.refreshToken=auth.refreshToken;this.expires=Date.now()+Number(auth.expiresIn)*1000;
      this.user={uid:auth.localId};
    }
    await this.refresh();
    if(!this.demo&&!this.netlify){this.user.role=this.state.members?.[this.user.uid];if(!this.user.role)throw new Error('This account has no role in this game. Ask the game administrator to add its UID.');}
    this.onStorage=e=>{if(e.key===this.key)this.refresh().catch(()=>{});};
    if(this.demo)window.addEventListener('storage',this.onStorage);
    this.timer=setInterval(()=>{if(!this.refreshing){this.refreshing=true;this.refresh().catch(()=>{}).finally(()=>this.refreshing=false);}},this.netlify?2000:1000);
  }
  netlifyURL(path=''){return `/.netlify/functions/game?game=${encodeURIComponent(this.game)}${path?'&path='+encodeURIComponent(path):''}`;}
  netlifyHeaders(){return {'X-CC-Role':this.user.role,'Content-Type':'application/json'};}
  async url(path=''){
    if(Date.now()>this.expires-60000){
      const auth=await this.request(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(this.config.apiKey)}`,{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',refresh_token:this.refreshToken})});
      this.token=auth.id_token;this.refreshToken=auth.refresh_token;this.expires=Date.now()+Number(auth.expires_in)*1000;
    }
    return `${this.config.databaseURL.replace(/\/$/,'')}/games/${encodeURIComponent(this.gameKey)}${path?'/'+path:''}.json?auth=${encodeURIComponent(this.token)}`;
  }
  async read(path=''){
    if(this.netlify)return this.request(this.netlifyURL(path),{headers:this.netlifyHeaders(),cache:'no-store'});
    if(this.demo){let value=JSON.parse(localStorage.getItem(this.key)||'{}');for(const part of path.split('/').filter(Boolean))value=value?.[part];return value??null;}
    return this.request(await this.url(path));
  }
  async refresh(){
    try{const state=await this.read();if(this.closed)return;const next=state||{};const changed=JSON.stringify(next)!==JSON.stringify(this.state);this.state=next;this.lastSync=Date.now();if(changed)this.onState(this.state);this.onStatus(this.demo?'Saved on this device':this.netlify?'Live · syncing every 2 seconds':'Live · syncing every second');}
    catch(error){this.onStatus('Sync unavailable · entries paused');throw error;}
  }
  can(role){return (this.demo&&this.user?.role==='demo')||this.user?.role==='coach'||this.user?.role===role;}
  async write(path,value,role){
    if(!this.can(role))throw new Error(`This action requires the ${role} account.`);
    if(this.demo){
      const state=JSON.parse(localStorage.getItem(this.key)||'{}');let node=state;const parts=path.split('/');
      for(const part of parts.slice(0,-1))node=node[part]??={};node[parts.at(-1)]=value;localStorage.setItem(this.key,JSON.stringify(state));
    }else if(this.netlify)await this.request(this.netlifyURL(),{method:'POST',headers:this.netlifyHeaders(),body:JSON.stringify({path,value})});
    else await this.request(await this.url(path),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
    // A successful write is acknowledged even if the following read is unavailable.
    await this.refresh().catch(()=>{});
  }
  close(){this.closed=true;clearInterval(this.timer);if(this.demo&&this.onStorage)window.removeEventListener('storage',this.onStorage);}
}
