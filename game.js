(function(global){
  'use strict';
  var WIDTH = 40, HEIGHT = 24, TILE = 24;
  var N_ROOMS_MIN=5, N_ROOMS_MAX=10;
  var ROOM_MIN=3, ROOM_MAX=8;
  var N_VCOR_MIN=3, N_VCOR_MAX=5;
  var N_HCOR_MIN=3, N_HCOR_MAX=5;
  var N_ENEMIES=10, N_POTIONS=10, N_SWORDS=2;

  function rnd(min, max){ return Math.floor(Math.random()*(max-min+1))+min; }
  function idx(x,y){ return y*WIDTH + x; }
  function inBounds(x,y){ return x>=0 && y>=0 && x<WIDTH && y<HEIGHT; }

  function Game(){
    this.$field = null;
    this.map = []; // 'wall' or 'floor'
    this.entities = {}; // id -> entity
    this.occ = {}; // index -> entity id
    this.items = {}; // index -> {type:'potion'|'sword'}
    this.hero = null;
    this.turn = 0;
  }

  Game.prototype.init = function(){
    this.$field = $('.field');
    this.resetState();
    this.bindKeys();
    this.render();
    this.log('Генерация завершена. Найдите мечи и уничтожьте врагов!');
  };

  Game.prototype.resetState = function(){
    var i;
    this.map = new Array(WIDTH*HEIGHT);
    for(i=0;i<this.map.length;i++) this.map[i] = 'wall';

    // Corridors first (spanning full map)
    var vc = rnd(N_VCOR_MIN,N_VCOR_MAX);
    var hc = rnd(N_HCOR_MIN,N_HCOR_MAX);
    var usedX = {}, usedY = {}, x, y;

    for(i=0;i<vc;i++){
      x = rnd(1, WIDTH-2);
      if(usedX[x]){ i--; continue; }
      usedX[x]=true;
      for(y=0;y<HEIGHT;y++) this.map[idx(x,y)] = 'floor';
    }
    for(i=0;i<hc;i++){
      y = rnd(1, HEIGHT-2);
      if(usedY[y]){ i--; continue; }
      usedY[y]=true;
      for(x=0;x<WIDTH;x++) this.map[idx(x,y)] = 'floor';
    }

    // Rooms that must intersect at least one corridor
    var vxs = Object.keys(usedX).map(function(k){return parseInt(k,10);});
    var vys = Object.keys(usedY).map(function(k){return parseInt(k,10);});
    var nRooms = rnd(N_ROOMS_MIN, N_ROOMS_MAX);
    for(i=0;i<nRooms;i++){
      var w = rnd(ROOM_MIN, ROOM_MAX);
      var h = rnd(ROOM_MIN, ROOM_MAX);
      var mustV = (Math.random()<0.5 || !vys.length); // intersect vertical or horizontal
      if(!vxs.length) mustV = false;
      var rx, ry;
      if(mustV){
        var vx = vxs[rnd(0, vxs.length-1)];
        rx = Math.max(0, Math.min(vx - rnd(0,w-1), WIDTH - w));
        ry = rnd(0, HEIGHT - h);
      } else {
        var hy = vys[rnd(0, vys.length-1)];
        ry = Math.max(0, Math.min(hy - rnd(0,h-1), HEIGHT - h));
        rx = rnd(0, WIDTH - w);
      }
      carveRect(this.map, rx, ry, w, h);
    }

    // Ensure outer frame is walls
    for(x=0;x<WIDTH;x++){ this.map[idx(x,0)]='wall'; this.map[idx(x,HEIGHT-1)]='wall'; }
    for(y=0;y<HEIGHT;y++){ this.map[idx(0,y)]='wall'; this.map[idx(WIDTH-1,y)]='wall'; }

    // Place items and entities
    this.entities = {}; this.occ = {}; this.items = {};
    // Place potions
    placeMany(this, 'potion', N_POTIONS);
    // Place swords
    placeMany(this, 'sword', N_SWORDS);
    // Place enemies
    var k;
    for(k=0;k<N_ENEMIES;k++){
      var pos = this.randomEmpty();
      var id = 'E'+k;
      var enemy = { id:id, type:'enemy', x:pos.x, y:pos.y, hp:60, maxhp:60, atk:10 };
      this.entities[id]=enemy;
      this.occ[idx(pos.x,pos.y)] = id;
    }
    // Place hero
    var p = this.randomEmpty();
    this.hero = { id:'H', type:'hero', x:p.x, y:p.y, hp:100, maxhp:100, atk:20, swords:0 };
    this.occ[idx(p.x,p.y)] = this.hero.id;

    // Update HUD
    updateHUD(this.hero);
  };

  function carveRect(map, rx, ry, w, h){
    var x,y;
    for(y=ry;y<ry+h;y++)
      for(x=rx;x<rx+w;x++)
        map[idx(x,y)]='floor';
  }

  function placeMany(game, type, count){
    var c=0, tries=0;
    while(c<count && tries<10000){
      tries++;
      var pos = game.randomEmpty();
      if(!pos) break;
      game.items[idx(pos.x,pos.y)] = { type:type };
      c++;
    }
  }

  Game.prototype.randomEmpty = function(){
    var safety=0;
    while(safety++<10000){
      var x = rnd(1, WIDTH-2), y = rnd(1, HEIGHT-2);
      if(this.map[idx(x,y)]==='floor' && !this.occ[idx(x,y)] && !this.items[idx(x,y)]){
        return {x:x,y:y};
      }
    }
    return null;
  };

  Game.prototype.bindKeys = function(){
    var self=this;
    document.addEventListener('keydown', function(ev){
      var key = ev.key || ev.keyCode;
      var handled=false;
      if(key=== 'w' || key=== 'W' || key===87){ handled=self.tryMove(0,-1); }
      else if(key==='s' || key==='S' || key===83){ handled=self.tryMove(0,1); }
      else if(key==='a' || key==='A' || key===65){ handled=self.tryMove(-1,0); }
      else if(key==='d' || key==='D' || key===68){ handled=self.tryMove(1,0); }
      else if(key===' ' || key===32){ handled=self.heroAttack(); }
      if(handled){ ev.preventDefault(); }
    });
  };

  Game.prototype.tryMove = function(dx,dy){
    var hx=this.hero.x+dx, hy=this.hero.y+dy;
    if(!inBounds(hx,hy)) return false;
    var i0=idx(this.hero.x,this.hero.y), i1=idx(hx,hy);
    if(this.map[i1] !== 'floor') return false;

    var occId = this.occ[i1];
    if(occId && this.entities[occId] && this.entities[occId].type==='enemy'){
      // bump-attack single enemy
      this.damageEnemy(this.entities[occId], this.hero.atk);
      this.afterPlayerTurn();
      return true;
    }

    // Move
    delete this.occ[i0];
    this.hero.x=hx; this.hero.y=hy;
    this.occ[i1]=this.hero.id;

    // Pickup
    var itm = this.items[i1];
    if(itm){
      if(itm.type==='potion'){
        var heal = 30;
        this.hero.hp = Math.min(this.hero.maxhp, this.hero.hp + heal);
        this.log('Вы выпили зелье: +'+heal+' HP');
      } else if(itm.type==='sword'){
        this.hero.swords += 1;
        this.hero.atk += 10;
        this.log('Вы подняли меч: +10 к урону');
      }
      delete this.items[i1];
      updateHUD(this.hero);
    }

    this.afterPlayerTurn();
    return true;
  };

  Game.prototype.heroAttack = function(){
    var self=this, hx=this.hero.x, hy=this.hero.y, hit=false;
    var dirs=[[1,0],[-1,0],[0,1],[0,-1]];
    for(var k=0;k<dirs.length;k++){
      var nx=hx+dirs[k][0], ny=hy+dirs[k][1];
      if(!inBounds(nx,ny)) continue;
      var occId = this.occ[idx(nx,ny)];
      if(occId && this.entities[occId] && this.entities[occId].type==='enemy'){
        this.damageEnemy(this.entities[occId], this.hero.atk);
        hit=true;
      }
    }
    if(hit){
      this.log('Вы атаковали ближайших противников.');
      this.afterPlayerTurn();
      return true;
    } else {
      this.log('Рядом нет целей.');
      return false;
    }
  };

  Game.prototype.damageEnemy = function(enemy, dmg){
    enemy.hp -= dmg;
    if(enemy.hp<=0){
      // remove
      delete this.entities[enemy.id];
      delete this.occ[idx(enemy.x, enemy.y)];
      this.log('Враг побежден!');
    } else {
      this.log('Враг получил '+dmg+' урона.');
    }
  };

  Game.prototype.afterPlayerTurn = function(){
    // Enemies attack if adjacent, then move randomly 0/1 step, then attack again if adjacent
    var self=this;
    Object.keys(this.entities).forEach(function(id){
      var e = self.entities[id];
      if(e.type!=='enemy') return;
      if(adjacent(e.x,e.y, self.hero.x,self.hero.y)){
        self.hero.hp -= e.atk;
      }
    });
    // Move enemies
    var dirs = [[1,0],[-1,0],[0,1],[0,-1]];
    var ids = Object.keys(this.entities);
    for(var i=0;i<ids.length;i++){
      var en=this.entities[ids[i]];
      if(!en || en.type!=='enemy') continue;
      var d = dirs[rnd(0, dirs.length-1)];
      var nx=en.x+d[0], ny=en.y+d[1];
      if(!inBounds(nx,ny)) continue;
      var ii=idx(nx,ny);
      if(this.map[ii]!=='floor') continue;
      if(this.occ[ii]) continue; // blocked
      // move
      delete this.occ[idx(en.x,en.y)];
      en.x=nx; en.y=ny;
      this.occ[ii]=en.id;
    }
    // Post-move enemy attack
    Object.keys(this.entities).forEach(function(id){
      var e = self.entities[id];
      if(e.type!=='enemy') return;
      if(adjacent(e.x,e.y, self.hero.x,self.hero.y)){
        self.hero.hp -= e.atk;
      }
    });

    // Dead check
    if(this.hero.hp<=0){
      this.hero.hp=0;
      updateHUD(this.hero);
      this.render();
      this.log('Вы погибли. Обновите страницу для новой карты.');
      // Unbind keys to freeze
      document.onkeydown = null;
      return;
    }

    updateHUD(this.hero);
    this.turn++;
    this.render();
  };

  function adjacent(x1,y1,x2,y2){
    var dx=Math.abs(x1-x2), dy=Math.abs(y1-y2);
    return (dx+dy)===1;
  }

  Game.prototype.render = function(){
    var html = '';
    // Draw base floor/walls
    for(var y=0;y<HEIGHT;y++){
      for(var x=0;x<WIDTH;x++){
        var i = idx(x,y);
        var cls = this.map[i]==='floor' ? 'floor' : 'wall';
        html += '<div class="tile '+cls+'" style="left:'+(x*TILE)+'px;top:'+(y*TILE)+'px;"></div>';
      }
    }
    // Items
    for(var k in this.items){
      var i=parseInt(k,10), it=this.items[k], px=(i%WIDTH), py=Math.floor(i/WIDTH);
      html += '<div class="tile '+it.type+'" style="left:'+(px*TILE)+'px;top:'+(py*TILE)+'px;"></div>';
    }
    // Enemies
    for(var id in this.entities){
      var e=this.entities[id];
      if(e.type!=='enemy') continue;
      html += '<div class="tile enemy" style="left:'+(e.x*TILE)+'px;top:'+(e.y*TILE)+'px;">'
           + '<div class="health" style="width:' + Math.max(0, Math.floor(100*e.hp/e.maxhp)) + '%;"></div>'
           + '</div>';
    }
    // Hero
    if(this.hero){
      html += '<div class="tile player" style="left:'+(this.hero.x*TILE)+'px;top:'+(this.hero.y*TILE)+'px;">'
           + '<div class="health" style="width:' + Math.max(0, Math.floor(100*this.hero.hp/this.hero.maxhp)) + '%;"></div>'
           + '</div>';
    }

    this.$field.empty().append(html);
  };

  Game.prototype.log = function(msg){
    $('#log').text(msg);
  };

  function updateHUD(hero){
    $('#hp').text(hero.hp);
    $('#atk').text(hero.atk);
    $('#swords').text(hero.swords);
  }

  // expose
  global.Game = Game;
})(window);
