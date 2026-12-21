import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../app/AuthContext';
import { rentalApi } from '../services/rentalApi';

export function useSavedProperties() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const savedQ = useQuery({
    queryKey: ['saved-properties', user?.id],
    queryFn: rentalApi.listSavedProperties,
    enabled: !!user,
    refetchOnMount: 'always',
  });

  const savedIds = new Set<number>(savedQ.data?.saved_ids || []);

  const toggleMutation = useMutation({
    mutationFn: async (propertyId: number) => {
      if (savedIds.has(propertyId)) {
        return rentalApi.unsaveProperty(propertyId);
      }
      return rentalApi.saveProperty(propertyId);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['saved-properties'] });
    },
  });

  const toggleSave = (propertyId: number) => {
    if (!user) {
      navigate('/login');
      return;
    }
    toggleMutation.mutate(propertyId);
  };

  return {
    savedItems: savedQ.data?.items || [],
    savedIds,
    isLoading: savedQ.isLoading,
    toggleSave,
    isToggling: toggleMutation.isPending,
  };
}
