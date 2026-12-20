export async function rankingAlias(identity){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));
 return 'Người học #'+Array.from(new Uint8Array(digest).slice(0,5),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
}

export const guestAlias=(deviceId,linkedUserId)=>rankingAlias(linkedUserId?'u:'+linkedUserId:'d:'+deviceId);
