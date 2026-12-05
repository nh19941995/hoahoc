const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
export const validPassword=value=>typeof value==='string'&&value.length>=4&&value.length<=64;
export async function hashPassword(password,salt){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256);
 return hex(new Uint8Array(bits));
}
export async function createPassword(password){
 const salt=hex(crypto.getRandomValues(new Uint8Array(16)));
 return {salt,hash:await hashPassword(password,salt)};
}
export async function checkPassword(password,salt,expected){
 if(!validPassword(password)||!salt||!expected)return false;
 const actual=await hashPassword(password,salt);let difference=actual.length^expected.length;
 for(let i=0;i<actual.length;i++)difference|=actual.charCodeAt(i)^expected.charCodeAt(i);
 return difference===0;
}
