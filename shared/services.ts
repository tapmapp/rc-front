export async function getConsumer(payload: any): Promise<any> {
    return await fetch(`/api/consumer`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem('token') as string}`,
      },
      body: JSON.stringify(payload),
    })
    .then(async (response: Response) => {
      return await response.json();
    })
    .catch((err) => console.log(err));
}