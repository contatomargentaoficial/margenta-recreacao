-- A tabela profissionais usa permissão por coluna. A coluna nova "apresentacao" ficou de fora:
-- o recreador não conseguia salvar o perfil (erro) nem ler a própria apresentação.
-- Leitura e escrita só nessa coluna; as linhas continuam protegidas pelas políticas RLS.
GRANT SELECT (apresentacao), UPDATE (apresentacao) ON public.profissionais TO authenticated;
