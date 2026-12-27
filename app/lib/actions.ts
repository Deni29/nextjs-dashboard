'use server';

import { z } from 'zod';
import { sql } from '@/app/lib/db';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth, signIn } from '@/auth';
import { AuthError } from 'next-auth';

const FormSchema = z.object({
    id: z.string(),
    customerId: z.uuid({ error: 'Please select a customer.' }),
    amount: z.string()
        .trim()
        .regex(/^\d+(?:\.\d{1,2})?$/, { message: 'Enter a positive amount with at most two decimal places.' })
        .transform(value => {
            const [dollars, cents = ''] = value.split('.');
            return Number(dollars) * 100 + Number(cents.padEnd(2, '0'));
        })
        .pipe(z.number().int().min(1, { message: 'Please enter an amount greater than $0.' }).max(2147483647)),
    status: z.enum(['pending', 'paid'], {
        error: 'Please select an invoice status.',
    }),
    date: z.string(),
});

const CreateInvoice = FormSchema.omit({ id: true, date: true });

// Use Zod to update the expected types
const UpdateInvoice = FormSchema.omit({ id: true, date: true });

export type State = {
    errors?: {
        customerId?: string[];
        amount?: string[];
        status?: string[];
    };
    message?: string | null;
};

async function requireInvoiceSession() {
    const session = await auth();
    if (!session?.user) redirect('/login');
}

export async function createInvoice(prevState: State, formData: FormData): Promise<State> {
    await requireInvoiceSession();
    // Validate form using Zod
    const validatedFields = CreateInvoice.safeParse({
        customerId: formData.get('customerId'),
        amount: formData.get('amount'),
        status: formData.get('status'),
    });

    // If form validation fails, return errors early. Otherwise, continue.
    if (!validatedFields.success) {
        return {
            errors: z.flattenError(validatedFields.error).fieldErrors,
            message: 'Missing Fields. Failed to Create Invoice.',
        };
    }

    // Prepare data for insertion into the database
    const { customerId, amount: amountInCents, status } = validatedFields.data;
    const date = new Date().toISOString().split('T')[0];

    // Insert data into the database
    try {
        const result = await sql`
        INSERT INTO invoices (customer_id, amount, status, date)
        SELECT id, ${amountInCents}::int, ${status}, ${date}::date FROM customers WHERE id = ${customerId}
    `;
        if (result.rowCount !== 1) return { errors: { customerId: ['Please select an existing customer.'] }, message: 'Failed to Create Invoice.' };
    } catch (error) {
        // If a database error occurs, return a more specific error.
        return {
            message: 'Database Error: Failed to Create Invoice.',
        };
    }

    // Revalidate the cache for the invoices page and redirect the user.
    revalidatePath('/dashboard/invoices');
    redirect('/dashboard/invoices');
}

export async function updateInvoice(
    id: string,
    prevState: State,
    formData: FormData,
): Promise<State> {
    await requireInvoiceSession();
    if (!z.uuid().safeParse(id).success) return { message: 'Invalid invoice ID.' };
    const validatedFields = UpdateInvoice.safeParse({
        customerId: formData.get('customerId'),
        amount: formData.get('amount'),
        status: formData.get('status'),
    });

    if (!validatedFields.success) {
        return {
            errors: z.flattenError(validatedFields.error).fieldErrors,
            message: 'Missing Fields. Failed to Update Invoice.',
        };
    }

    const { customerId, amount: amountInCents, status } = validatedFields.data;

    try {
        const result = await sql`
        UPDATE invoices
        SET customer_id = ${customerId}, amount = ${amountInCents}, status = ${status}
        WHERE id = ${id} AND EXISTS (SELECT 1 FROM customers WHERE id = ${customerId})
    `;
        if (result.rowCount !== 1) return { message: 'Invoice or customer not found.' };
    } catch (error) {
        return { message: 'Database Error: Failed to Update Invoice.' };
    }

    revalidatePath('/dashboard/invoices');
    redirect('/dashboard/invoices');
}

export async function deleteInvoice(id: string) {
    await requireInvoiceSession();
    if (!z.uuid().safeParse(id).success) return { message: 'Invalid invoice ID.' };
    try {
        const result = await sql`DELETE FROM invoices WHERE id = ${id}`;
        if (result.rowCount !== 1) return { message: 'Invoice not found.' };
        revalidatePath('/dashboard/invoices');
        return { message: 'Deleted Invoice.' };
    } catch (error) {
        return { message: 'Database Error: Failed to Delete Invoice.' };
    }
}

export async function authenticate(
    prevState: string | undefined,
    formData: FormData,
) {
    try {
        await signIn('credentials', formData);
    } catch (error) {
        if (error instanceof AuthError) {
            switch (error.type) {
                case 'CredentialsSignin':
                    return 'Invalid credentials.';
                default:
                    return 'Something went wrong.';
            }
        }
        throw error;
    }
}