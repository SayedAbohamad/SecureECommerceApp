import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { userApi } from '../../../api';
import { LoadingOverlay } from '../../../components/common/LoadingOverlay';

export const UsersPage = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<boolean | ''>('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const {
    data: response,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['users', search, roleFilter, statusFilter, page],
    queryFn: () => userApi.getAll({
      search: search || undefined,
      roleFilter: roleFilter || undefined,
      statusFilter: statusFilter === '' ? undefined : statusFilter,
      page,
      pageSize,
    }),
  });

  const users = response?.users || [];
  const totalCount = response?.totalCount || 0;
  const totalPages = Math.ceil(totalCount / pageSize);

  const handleToggleLock = async (userId: string, current?: boolean) => {
    try {
      await userApi.updateStatus(userId, { lockoutEnabled: !current });
      queryClient.invalidateQueries({ queryKey: ['users'] });
    } catch (error) {
      console.error(error);
      const { showToast } = await import('../../../utils/toast');
      showToast.error(t('admin.usersPage.unableToUpdateStatus'));
    }
  };

  const handleDelete = async (userId: string) => {
    if (!window.confirm(t('admin.usersPage.confirmDelete'))) {
      return;
    }
    try {
      await userApi.remove(userId);
      queryClient.invalidateQueries({ queryKey: ['users'] });
    } catch (error) {
      console.error(error);
      const { showToast } = await import('../../../utils/toast');
      showToast.error(t('admin.usersPage.unableToDelete'));
    }
  };

  const handleEditRoles = async (userId: string, roles: string[]) => {
    const nextRoles = prompt(t('admin.usersPage.editRolesPrompt'), roles.join(','));
    if (nextRoles === null) {
      return;
    }
    const payload = nextRoles
      .split(',')
      .map((role) => role.trim())
      .filter(Boolean);

    try {
      await userApi.updateRoles(userId, { roles: payload });
      queryClient.invalidateQueries({ queryKey: ['users'] });
    } catch (error) {
      console.error(error);
      const { showToast } = await import('../../../utils/toast');
      showToast.error(t('admin.usersPage.unableToUpdateRoles'));
    }
  };

  const handleSearch = () => {
    setPage(1); // Reset to first page on search
    queryClient.invalidateQueries({ queryKey: ['users'] });
  };

  if (isLoading) {
    return <LoadingOverlay />;
  }

  if (isError) {
    return <div className="alert alert-danger">{t('admin.usersPage.loadError')}</div>;
  }

  return (
    <div className="container-fluid admin-page">
      <div className="card border-0 shadow-sm">
        <div className="card-body">
          <h5 className="fw-semibold mb-3">{t('admin.usersPage.title')}</h5>

          {/* Search Bar */}
          <div className="row mb-3">
            <div className="col-md-6">
              <div className="input-group">
                <input
                  type="text"
                  className="form-control"
                  placeholder={t('admin.usersPage.searchPlaceholder')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <button className="btn btn-outline-secondary" onClick={handleSearch}>
                  {t('admin.usersPage.search')}
                </button>
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="row mb-3">
            <div className="col-md-3">
              <select
                className="form-select"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                  queryClient.invalidateQueries({ queryKey: ['users'] });
                }}
              >
                <option value="">{t('admin.usersPage.allRoles')}</option>
                <option value="Admin">{t('admin.usersPage.roleAdmin')}</option>
                <option value="Manager">{t('admin.usersPage.roleManager')}</option>
                <option value="Customer">{t('admin.usersPage.roleCustomer')}</option>
              </select>
            </div>
            <div className="col-md-3">
              <select
                className="form-select"
                value={statusFilter === '' ? '' : statusFilter.toString()}
                onChange={(e) => {
                  const value = e.target.value === '' ? '' : e.target.value === 'true';
                  setStatusFilter(value);
                  setPage(1);
                  queryClient.invalidateQueries({ queryKey: ['users'] });
                }}
              >
                <option value="">{t('admin.usersPage.allStatus')}</option>
                <option value="false">{t('admin.usersPage.statusActive')}</option>
                <option value="true">{t('admin.usersPage.statusLocked')}</option>
              </select>
            </div>
          </div>

          <div className="table-responsive">
            <table className="table align-middle">
              <thead>
                <tr>
                  <th>{t('admin.usersPage.name')}</th>
                  <th>{t('admin.usersPage.email')}</th>
                  <th>{t('admin.usersPage.roles')}</th>
                  <th>{t('admin.usersPage.status')}</th>
                  <th className="text-end">{t('admin.usersPage.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {users?.map((user) => (
                  <tr key={user.id}>
                    <td>{user.fullName ?? t('admin.usersPage.notAvailable')}</td>
                    <td>{user.email}</td>
                    <td>
                      <span className="badge bg-secondary">{user.roles.join(', ')}</span>
                    </td>
                    <td>{user.lockoutEnabled ? <span className="badge bg-warning">{t('admin.usersPage.locked')}</span> : <span className="badge bg-success">{t('admin.usersPage.active')}</span>}</td>
                    <td className="text-end">
                      <div className="btn-group flex-wrap gap-1 justify-content-end">
                        <button
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => handleEditRoles(user.id, user.roles)}
                        >
                          {t('admin.usersPage.editRoles')}
                        </button>
                        <button
                          className="btn btn-sm btn-outline-warning"
                          onClick={() => handleToggleLock(user.id, user.lockoutEnabled)}
                        >
                          {t('admin.usersPage.toggleLock')}
                        </button>
                        <button
                          className="btn btn-sm btn-outline-danger"
                          onClick={() => handleDelete(user.id)}
                        >
                          {t('admin.usersPage.delete')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Info */}
          <div className="d-flex justify-content-between align-items-center mt-3">
            <div>
              {t('admin.usersPage.showingUsers', { count: users.length, total: totalCount })}
            </div>
            <div className="d-flex gap-2">
              <button
                className="btn btn-outline-primary"
                disabled={page === 1}
                onClick={() => {
                  setPage(page - 1);
                  queryClient.invalidateQueries({ queryKey: ['users'] });
                }}
              >
                {t('admin.usersPage.previous')}
              </button>
              <span className="align-self-center">{t('admin.usersPage.pageOf', { page, total: totalPages })}</span>
              <button
                className="btn btn-outline-primary"
                disabled={page >= totalPages}
                onClick={() => {
                  setPage(page + 1);
                  queryClient.invalidateQueries({ queryKey: ['users'] });
                }}
              >
                {t('admin.usersPage.next')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

