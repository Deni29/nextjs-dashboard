import CustomersTable from '@/app/ui/customers/table';
import { fetchFilteredCustomers } from '@/app/lib/data';

export default async function Page({
    searchParams,
}: {
    searchParams?: Promise<{ query?: string | string[] }>;
}) {
    const filters = await searchParams;
    const query = typeof filters?.query === 'string' ? filters.query : '';
    const customers = await fetchFilteredCustomers(query);
    return <CustomersTable customers={customers} />;
}
