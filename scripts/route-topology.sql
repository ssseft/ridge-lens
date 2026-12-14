-- psql -v mountain=... -f scripts/route-topology.sql
BEGIN READ ONLY;
WITH RECURSIVE lines AS MATERIALIZED (
  SELECT t.*, ST_CoveredBy(geom,analysis_area) AS inside,
         ST_AsHEXEWKB(ST_StartPoint(geom)) a, ST_AsHEXEWKB(ST_EndPoint(geom)) b,
         count(*) OVER (PARTITION BY source_dataset,source_version,source_mountain_code,source_id) parts
  FROM trail_segments t JOIN mountains m ON m.id=t.mountain_id WHERE mountain_id=:'mountain'
), ends AS (
  SELECT id,a node,b other FROM lines UNION ALL SELECT id,b,a FROM lines
), nodes AS MATERIALIZED (
  SELECT node,count(*) degree,min(id) sample,ST_GeomFromEWKB(decode(node,'hex')) pt FROM ends GROUP BY node
), reach(root,node) AS (
  SELECT node,node FROM nodes UNION
  SELECT r.root,e.other FROM reach r JOIN ends e USING(node)
), components AS (
  SELECT node,min(root) component FROM reach GROUP BY node
), gaps AS (
  SELECT n.*,p.* FROM nodes n CROSS JOIN LATERAL (
    SELECT m.sample peer,ST_Distance(n.pt::geography,m.pt::geography) metres
    FROM nodes m WHERE m.node<>n.node ORDER BY metres,m.node LIMIT 1
  ) p WHERE n.degree=1
), pairs AS (
  SELECT l.id,r.id peer, ST_Equals(l.geom,r.geom) same, l.a=r.b AND l.b=r.a reversed,
    ST_Crosses(l.geom,r.geom) crossing,
    ST_Relate(l.geom,r.geom,'*T*******') OR ST_Relate(l.geom,r.geom,'***T*****') junction
  FROM lines l JOIN lines r ON l.id<r.id AND ST_Intersects(l.geom,r.geom)
)
SELECT :'mountain' mountain, array_agg(distinct source_version) versions,count(*) edges,
 count(*) FILTER(WHERE NOT ST_IsValid(geom) OR ST_IsEmpty(geom)) invalid,
 count(*) FILTER(WHERE parts>1) split_members,count(*) FILTER(WHERE NOT inside) outside,
 count(*) FILTER(WHERE inside IS NULL) unknown_aoi,
 count(*) FILTER(WHERE NOT ST_IsSimple(geom)) non_simple,
 (SELECT count(*) FROM nodes) nodes,(SELECT count(*) FROM nodes WHERE degree=1) dangling,
 (SELECT count(distinct component) FROM components) components,
 count(*)-(SELECT count(*) FROM nodes)+(SELECT count(distinct component) FROM components) cycle_rank,
 (SELECT count(*) FROM pairs WHERE same) duplicates,
 (SELECT count(*) FROM pairs WHERE same AND reversed) reversed_duplicates,
 (SELECT count(*) FROM pairs WHERE crossing) crossings,
 (SELECT count(*) FROM pairs WHERE junction) endpoint_interior,
 (SELECT percentile_cont(array[0,0.25,0.5,0.75,1]) WITHIN GROUP(ORDER BY metres) FROM gaps) nearest_m,
 (SELECT array_agg(row(sample,peer,metres,ST_AsText(pt))) FROM
    (SELECT * FROM gaps ORDER BY metres,sample LIMIT 3) g) nearest_samples,
 (SELECT row(l.id,r.id,ST_AsText(ST_EndPoint(l.geom)),l.length_m+r.length_m)
    FROM lines l JOIN lines r ON l.b=r.a AND l.id<>r.id ORDER BY l.id,r.id LIMIT 1) exact_sample
FROM lines;
ROLLBACK;
