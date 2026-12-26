export const avatars=[
 {id:'default',name:'Trứng lửa',price:0,detail:'Ngủ yên trong tổ than hồng'},
 {id:'sprout',name:'Phượng mới nở',price:50,detail:'Phá vỏ chào ngày học đầu tiên'},
 {id:'nebula',name:'Phượng non',price:100,detail:'Đủ lông đủ cánh · tập bay'},
 {id:'phoenix',name:'Phượng hoàng',price:1000,detail:'Trưởng thành · bờm lửa rực rỡ'},
 {id:'dragon',name:'Phượng hoàng tái sinh',price:5000,detail:'Vươn cánh từ tro tàn · viền vàng'}
];
export function avatarMarkup(id,size=48){const a=avatars.find(a=>a.id===id)||avatars[0];return `<img class="game-avatar" src="avatars/${a.id}.svg" width="${size}" height="${size}" alt="${a.name}">`;}
