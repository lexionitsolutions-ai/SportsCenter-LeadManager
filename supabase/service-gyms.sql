-- Requested gym directory entries. Temporary number supplied by the administrator.
-- Do not infer owner identities, locations or active AMC contracts.
insert into public.gyms(name,contact,phone,location,amc_renewal)
select name,'Owner to be confirmed','8261917690','Location to be confirmed',null
from (values ('Zenith Fitness'),('Slim Possible'),('Raw Gym'),('Ruggedian'),('TRN Fitness')) requested(name)
where not exists(select 1 from public.gyms g where lower(trim(g.name))=lower(requested.name));
