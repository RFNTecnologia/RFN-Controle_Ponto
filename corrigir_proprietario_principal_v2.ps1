$ErrorActionPreference = 'Stop'

$storagePath = Join-Path (Get-Location) 'src/data/storage.js'
$adminPath = Join-Path (Get-Location) 'src/components/Admin.jsx'

if (!(Test-Path $storagePath)) { throw "Arquivo não encontrado: $storagePath. Execute este script na raiz do projeto." }
if (!(Test-Path $adminPath)) { throw "Arquivo não encontrado: $adminPath. Execute este script na raiz do projeto." }

function Replace-ExactlyOnce {
    param(
        [string]$Content,
        [string]$Old,
        [string]$New,
        [string]$Description
    )

    $count = ([regex]::Matches($Content, [regex]::Escape($Old))).Count
    if ($count -ne 1) {
        throw "Não foi possível aplicar '$Description': esperado 1 trecho idêntico, encontrado $count. Nenhum arquivo foi gravado."
    }

    return $Content.Replace($Old, $New)
}

$storage = [System.IO.File]::ReadAllText($storagePath).Replace("`r`n", "`n")
$admin = [System.IO.File]::ReadAllText($adminPath).Replace("`r`n", "`n")

# ---------- storage.js: adicionar consulta aos perfis oficiais ----------
$old = @'
  const [
    employees,
    records,
'@
$new = @'
  const [
    employees,
    profiles,
    records,
'@
$storage = Replace-ExactlyOnce $storage $old $new 'incluir perfis na carga inicial'

$old = @'
    client
      .from('employees')
      .select('id,data,auth_user_id,company_id')
      .eq('company_id', companyId),

    client
      .from('time_records')
'@
$new = @'
    client
      .from('employees')
      .select('id,data,auth_user_id,company_id')
      .eq('company_id', companyId),

    client
      .from('profiles')
      .select('id,role,active,requires_password_setup')
      .eq('company_id', companyId),

    client
      .from('time_records')
'@
$storage = Replace-ExactlyOnce $storage $old $new 'consultar papéis oficiais dos perfis'

$old = @'
    employees,
    records,
    holidays,
'@
$new = @'
    employees,
    profiles,
    records,
    holidays,
'@
$storage = Replace-ExactlyOnce $storage $old $new 'validar resultado da consulta de perfis'

$old = @'
  empregadosCache = (employees.data || []).map((row) => {
    const dados = { ...row.data };

    delete dados.id;
    delete dados.senha;

    return {
      ...dados,
      id: row.id,
      authUserId: row.auth_user_id,
      companyId: row.company_id,
    };
  });
'@
$new = @'
  const perfisPorUsuario = new Map(
    (profiles.data || []).map((profile) => [profile.id, profile])
  );

  empregadosCache = (employees.data || []).map((row) => {
    const dados = { ...(row.data || {}) };
    const perfil = row.auth_user_id
      ? perfisPorUsuario.get(row.auth_user_id)
      : null;

    delete dados.id;
    delete dados.senha;
    delete dados.auth_user_id;
    delete dados.company_id;
    delete dados.companyId;
    delete dados.role;

    // O papel oficial vem de profiles; o JSON legado não define privilégios.
    const role = perfil?.role || 'employee';
    const ativo = perfil ? perfil.active === true : dados.ativo !== false;

    return {
      ...dados,
      id: row.id,
      authUserId: row.auth_user_id,
      companyId: row.company_id,
      role,
      admin: ['owner', 'admin', 'hr'].includes(role),
      isOwner: role === 'owner',
      ativo,
      active: ativo,
    };
  });
'@
$storage = Replace-ExactlyOnce $storage $old $new 'carregar papel oficial e identificar o proprietário'

$old = @'
    admin: data.employee.admin ?? (role === 'admin'),
    ativo: true,
'@
$new = @'
    role: data.employee.role || role,
    isOwner: data.employee.role === 'owner',
    admin: data.employee.admin ?? (role === 'admin'),
    ativo: true,
'@
$storage = Replace-ExactlyOnce $storage $old $new 'guardar papel oficial no cache do novo colaborador'

# Aceita as duas variantes encontradas no arquivo local:
#   const atualizado = { ...dados };
#   const atualizado = { ...original, ...dados };
# Sempre preserva os dados originais antes de aplicar as alterações do formulário.
$pattern = '(?s)  const atualizado = \{\s*(?:\.\.\.original,\s*)?\.\.\.dados,\s*\};\s*(?=  const legado = limparDadosSensíveis\(atualizado\);)'
$patternMatches = [regex]::Matches($storage, $pattern)
if ($patternMatches.Count -ne 1) {
    throw "Não foi possível proteger o proprietário na camada de dados: esperado 1 bloco de atualização, encontrado $($patternMatches.Count). Nenhum arquivo foi gravado."
}
$replacement = @'
  if (
    original.role === 'owner' &&
    (dados.ativo === false || dados.admin === false)
  ) {
    throw new Error('O proprietário principal não pode ser desativado ou rebaixado.');
  }

  const atualizado = {
    ...original,
    ...dados,
  };

'@
$storageRegex = [regex]::new($pattern)
$storage = $storageRegex.Replace($storage, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $replacement }, 1)

# ---------- Admin.jsx: apresentar e proteger o proprietário ----------
$old = @'
  const remover = async (id) => {
    if (window.confirm('Remover este colaborador?')) {
      try {
        await deleteEmpregado(id);
        refresh();
      } catch (error) {
        setSaveError(error.message);
      }
    }
  };
'@
$new = @'
  const remover = async (id) => {
    const alvo = empregados.find((emp) => String(emp.id) === String(id));

    if (alvo?.role === 'owner' || alvo?.isOwner === true) {
      setSaveError('O administrador principal da empresa não pode ser removido.');
      return;
    }

    if (window.confirm('Remover este colaborador?')) {
      try {
        await deleteEmpregado(id);
        refresh();
      } catch (error) {
        setSaveError(error.message);
      }
    }
  };
'@
$admin = Replace-ExactlyOnce $admin $old $new 'bloquear remoção do proprietário na interface'

$old = @'
      admin: Boolean(emp.admin),
'@
$new = @'
      admin: ['owner', 'admin', 'hr'].includes(emp.role) || Boolean(emp.admin),
'@
$admin = Replace-ExactlyOnce $admin $old $new 'manter tipo administrativo ao editar proprietário ou RH'

$old = @'
                  <div className="form-group">
                    <label>Tipo</label>
                    <div className="btn-group">
                      <button type="button" className={`btn-radio ${!form.admin ? 'active' : ''}`} onClick={() => setForm({ ...form, admin: false })}>Funcionário</button>
                      <button type="button" className={`btn-radio ${form.admin ? 'active' : ''}`} onClick={() => setForm({ ...form, admin: true })}>Administrador</button>
                    </div>
                  </div>
'@
$new = @'
                  <div className="form-group">
                    <label>Tipo</label>
                    {editId && empregados.find((emp) => String(emp.id) === String(editId))?.role === 'owner' ? (
                      <p className="text-muted">
                        Proprietário principal — papel protegido e não pode ser alterado por este formulário.
                      </p>
                    ) : (
                      <div className="btn-group">
                        <button type="button" className={`btn-radio ${!form.admin ? 'active' : ''}`} onClick={() => setForm({ ...form, admin: false })}>Funcionário</button>
                        <button type="button" className={`btn-radio ${form.admin ? 'active' : ''}`} onClick={() => setForm({ ...form, admin: true })}>Administrador</button>
                      </div>
                    )}
                  </div>
'@
$admin = Replace-ExactlyOnce $admin $old $new 'proteger papel de proprietário no formulário de edição'

$old = @'
                    <td>{e.admin ? 'Admin' : 'Funcionário'}</td>
'@
$new = @'
                    <td>
                      {e.role === 'owner'
                        ? 'Proprietário principal'
                        : e.role === 'admin'
                          ? 'Administrador'
                          : e.role === 'hr'
                            ? 'Recursos Humanos'
                            : 'Funcionário'}
                    </td>
'@
$admin = Replace-ExactlyOnce $admin $old $new 'exibir o papel oficial do usuário'

$old = @'
                    <td>
                      <button className="btn-small btn-secondary" onClick={() => editar(e)}>Editar</button>
                      <button className="btn-small btn-danger" onClick={() => remover(e.id)}>Remover</button>
                    </td>
'@
$new = @'
                    <td>
                      <button className="btn-small btn-secondary" onClick={() => editar(e)}>Editar</button>
                      {e.role === 'owner' || e.isOwner === true ? (
                        <span className="text-muted" title="O proprietário principal não pode ser removido.">
                          Protegido
                        </span>
                      ) : (
                        <button className="btn-small btn-danger" onClick={() => remover(e.id)}>Remover</button>
                      )}
                    </td>
'@
$admin = Replace-ExactlyOnce $admin $old $new 'ocultar ação de remoção do proprietário principal'

# Só grava depois que todas as substituições dos dois arquivos forem validadas.
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
Copy-Item $storagePath "$storagePath.bak-owner-$timestamp"
Copy-Item $adminPath "$adminPath.bak-owner-$timestamp"

[System.IO.File]::WriteAllText($storagePath, $storage, [System.Text.UTF8Encoding]::new($false))
[System.IO.File]::WriteAllText($adminPath, $admin, [System.Text.UTF8Encoding]::new($false))

Write-Host ''
Write-Host 'Correção aplicada com sucesso.' -ForegroundColor Green
Write-Host 'Backups criados:' -ForegroundColor Cyan
Write-Host "  $storagePath.bak-owner-$timestamp"
Write-Host "  $adminPath.bak-owner-$timestamp"
Write-Host ''
Write-Host 'Próximo passo: execute npm run build.' -ForegroundColor Yellow
