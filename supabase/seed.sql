-- Local synthetic inventory only.
with stages(zone,prefix,suffix,size,base) as (values
 ('Trệt','','',8,0),('Trệt A','','A',8,8),('Lầu 1','1.','',8,16),('Lầu 1A','1.','A',8,24),
 ('Lầu 2A','2.','A',8,32),('Nhóm A','A','',4,40),('Trệt B','','B',3,44),('Lầu 1B','1.','B',3,47))
insert into motel.rooms(code,zone,route_order,list_price)
select prefix||i||suffix,zone,base+i,2500000 from stages cross join lateral generate_series(1,size) i;
insert into motel.rooms(room_kind) values('waiting');
insert into motel.meters(room_id,kind,installed_at)
select id,kind,'2020-01-01' from motel.rooms cross join (values('water'),('electricity')) m(kind) where room_kind='regular';

-- Exercise the operational states in the same inventory used for move-in.
update motel.rooms set condition='maintenance' where code='3B';
with request as (
 insert into motel.requests(name,state) values('Yêu cầu thử','invited') returning id
)
insert into motel.holds(request_id,room_id,state,expires_at)
select request.id,rooms.id,'active',now()+interval '1 day'
from request cross join motel.rooms where rooms.code='1.2B';
