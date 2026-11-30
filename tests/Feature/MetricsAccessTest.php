<?php

// The scrape endpoint needs METRICS_TOKEN everywhere a stranger could reach
// it. Only a developer's machine and the test suite may leave it unset.

it('is closed without a configured token outside local and testing', function (string $environment) {
    config(['services.metrics.token' => null]);
    $this->app['env'] = $environment;

    $this->get('/api/metrics')->assertForbidden();
    $this->getJson('/api/v1/metrics')->assertForbidden();
})->with(['staging', 'production']);

it('stays open without a token while developing and testing', function (string $environment) {
    config(['services.metrics.token' => null]);
    $this->app['env'] = $environment;

    expect($this->get('/api/metrics')->status())->not->toBeIn([401, 403]);
})->with(['local', 'testing']);

it('asks for the configured token in every environment', function (string $environment) {
    config(['services.metrics.token' => 'scrape-secret']);
    $this->app['env'] = $environment;

    $this->get('/api/metrics')->assertUnauthorized();
    $this->withToken('wrong')->get('/api/metrics')->assertUnauthorized();
    expect($this->withToken('scrape-secret')->get('/api/metrics')->status())->not->toBeIn([401, 403]);
})->with(['testing', 'staging', 'production']);
