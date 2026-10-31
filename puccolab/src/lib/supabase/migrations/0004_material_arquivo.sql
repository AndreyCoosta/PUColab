-- 0004: todo material precisa de arquivo anexado. Rode depois da 0003.
-- (Fóruns continuam sem arquivo, como já exigia items_kind_fields.)
alter table public.items
  add constraint items_material_file check (kind <> 'material' or (file_path is not null and file_name is not null));
