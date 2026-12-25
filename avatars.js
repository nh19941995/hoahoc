export const avatars=[
 {id:'default',name:'Người học',price:0,detail:'Khởi đầu hành trình'},
 {id:'sprout',name:'Mầm tri thức',price:50,detail:'Chậu cây nhỏ · lớn lên mỗi ngày'},
 {id:'nebula',name:'Cú tinh vân',price:100,detail:'Mắt tròn thức khuya · bạn đồng hành ôn đêm'},
 {id:'phoenix',name:'Phượng hoàng',price:1000,detail:'Bờm lửa rực rỡ · vấp ngã rồi bay lên'},
 {id:'dragon',name:'Long vương ngân hà',price:5000,detail:'Sừng vàng · vảy ngọc · viền vàng độc quyền'}
];
export function avatarMarkup(id,size=48){const a=avatars.find(a=>a.id===id)||avatars[0];return `<img class="game-avatar" src="avatars/${a.id}.svg" width="${size}" height="${size}" alt="${a.name}">`;}
