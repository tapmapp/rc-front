import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
    try {

        console.log(process.env.NEXT_PUBLIC_RC);

        const body = await request.json();

        // Make the API call
        const res = await fetch(`${process.env.NEXT_PUBLIC_RC}/stream/consumer`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                // "Authorization": request.headers.get('authorization')!
            },
            body: JSON.stringify(body),
        });

        const data = await res.json();
        return NextResponse.json(data);

    } catch (error) {
        throw new Error(`API request failed with status ${error}`);
    }
}