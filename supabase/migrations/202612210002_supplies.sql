-- Run after the initial migration. No shop records or users are overwritten.
begin;
select pg_advisory_xact_lock(81427301);
create unique index if not exists mo_single_owner on mo_private.operators(role) where role='admin';
insert into mo_private.records(kind,data)
select 'product',jsonb_build_object('name',v.name,'category',v.category,'image',v.image,'availability','ask')
from (values
    ('Manual knapsack sprayer','equipment',36),
    ('Battery sprayer','equipment',37),
    ('Sprayer nozzle set','partSale',38),
    ('Sprayer lance','partSale',39),
    ('Sprayer hose','partSale',40),
    ('Sprayer seal kit','partSale',41),
    ('Single super phosphate (SSP)','fert',42),
    ('NPK 10-26-26','fert',43),
    ('Ammonium sulphate','fert',44),
    ('Zinc sulphate','fert',45),
    ('Vermicompost','fert',46),
    ('Elemental sulphur','fert',47)
) as v(name,category,image)
where not exists (select 1 from mo_private.records r where r.kind='product' and lower(trim(r.data->>'name'))=lower(v.name));
commit;
