INSERT INTO admin_accounts (username, salt, password_hash)
VALUES (
    'admin',
    decode('751cd2d482e765f74b7f05641d463c60', 'hex'),
    decode('5bac4c264aa876f250090a084abb1a0d643be9fb46dc948e47a43bd7202c4931', 'hex')
)
ON CONFLICT (username) DO NOTHING;
