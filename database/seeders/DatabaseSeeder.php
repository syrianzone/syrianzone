<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {

        User::factory()->create([
            'name' => 'Test User',
            'email' => 'test@example.com',
        ]);

        $this->call([
            AtlasSeeder::class,
            GuessWhoSeeder::class,
            HouseMembers2026Seeder::class,
            PhonebookSeeder::class,
        ]);
    }
}
