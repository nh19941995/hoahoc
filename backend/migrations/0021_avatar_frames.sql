ALTER TABLE profiles ADD COLUMN avatar_frame TEXT NOT NULL DEFAULT 'none'
  CHECK (avatar_frame IN ('none', 'lua', 'huong-duong', 'mat-troi', 'lua-den'));
