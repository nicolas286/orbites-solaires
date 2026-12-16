// Mean radii in km. Shape ratios and tints are illustrative, not shape models.
// Axes are radial, polar and tangential. Two distant irregulars spin freely.
export const additions = [
  [505,"Amalthée",83.5,"#cd9379",1.48,.78],
  [506,"Himalia",85,"#978878",1.18,.88,7.7819],
  [514,"Thébé",49.3,"#bd8871",1.18,.84],
  [515,"Adrasthée",8.2,"#bfa28c",1.23,.74],
  [516,"Métis",21.5,"#aa9385",1.37,.78],
  [609,"Phœbé",106.5,"#999590",1.03,.96,9.2735],
  [610,"Janus",89.2,"#cbc5b7",1.14,.86],
  [611,"Épiméthée",58.2,"#c6bba9",1.12,.91],
  [615,"Atlas",15.1,"#e3cfb2",1.29,.62],
  [616,"Prométhée",43.1,"#d1c1a8",1.49,.68],
  [617,"Pandore",40.6,"#dac9b3",1.28,.78],
  [618,"Pan",14,"#e7d2ab",1.2,.73],
  [706,"Cordélia",20.1,"#8d9297",1.29,.85],
  [707,"Ophélie",21.4,"#898d98",1.24,.86],
  [715,"Puck",81,"#8a8886",1.06,.96],
  [803,"Naïade",29,"#8e8992",1.45,.75],
  [804,"Thalassa",40,"#9f9793",1.31,.84],
  [805,"Despina",74,"#999595",1.23,.87],
  [806,"Galatée",79,"#aba3a1",1.19,.87],
  [807,"Larissa",96,"#afa9ad",1.12,.90],
  [808,"Protée",208,"#a09b98",1.06,.97],
  [814,"Hippocampe",17,"#9a9696",1.09,.94],
].map(([id,name,r,color,x,y,hours])=>({
  id,name,r,color,parent:Math.floor(id/100)*100+99,kind:"moon",moon:true,
  approximateShape:[x,y,1/(x*y)], rot:hours ? hours/24 : undefined,
}));
